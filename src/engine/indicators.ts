import type {
  BollingerResult,
  Candle,
  DivergenceDirection,
  IndicatorSnapshot,
  MacdResult,
  MomentumDivergenceDetail,
} from './types.ts';

export interface IndicatorOptions {
  bbPeriod?: number;
  bbStdDev?: number;
  rsiPeriod?: number;
  stochPeriod?: number;
}

export function sma(values: number[], period: number): number {
  if (values.length < period || period <= 0) return NaN;
  let sum = 0;
  for (let i = values.length - period; i < values.length; i++) {
    sum += values[i];
  }
  return sum / period;
}

export function emaSeries(values: number[], period: number): number[] {
  if (values.length === 0 || period <= 0) return [];
  const k = 2 / (period + 1);
  const out: number[] = [];
  let prev = values[0];
  for (let i = 0; i < values.length; i++) {
    if (i === 0) {
      prev = values[0];
    } else if (i < period) {
      // Warmup seed using running mean until period length
      let sum = 0;
      for (let j = 0; j <= i; j++) sum += values[j];
      prev = sum / (i + 1);
    } else {
      prev = values[i] * k + prev * (1 - k);
    }
    out.push(prev);
  }
  return out;
}

export function rsiSeries(closes: number[], period = 14): number[] {
  const out = new Array<number>(closes.length).fill(NaN);
  if (closes.length <= period || period <= 0) return out;

  let avgGain = 0;
  let avgLoss = 0;
  for (let i = 1; i <= period; i++) {
    const diff = closes[i] - closes[i - 1];
    if (diff >= 0) avgGain += diff;
    else avgLoss -= diff;
  }
  avgGain /= period;
  avgLoss /= period;

  out[period] = avgLoss === 0 ? 100 : 100 - 100 / (1 + avgGain / avgLoss);

  for (let i = period + 1; i < closes.length; i++) {
    const diff = closes[i] - closes[i - 1];
    const gain = diff > 0 ? diff : 0;
    const loss = diff < 0 ? -diff : 0;
    avgGain = (avgGain * (period - 1) + gain) / period;
    avgLoss = (avgLoss * (period - 1) + loss) / period;
    out[i] = avgLoss === 0 ? 100 : 100 - 100 / (1 + avgGain / avgLoss);
  }
  return out;
}

export function calculateBollingerSeries(
  closes: number[],
  period = 20,
  stdMult = 2
): BollingerResult[] {
  const results: BollingerResult[] = [];
  const widths: number[] = [];

  for (let i = 0; i < closes.length; i++) {
    if (i + 1 < period) {
      results.push({
        mid: NaN,
        upper: NaN,
        lower: NaN,
        width: NaN,
        avgWidth: NaN,
        widthPercentile: 50,
      });
      continue;
    }
    let sum = 0;
    for (let j = i - period + 1; j <= i; j++) sum += closes[j];
    const mid = sum / period;

    let variance = 0;
    for (let j = i - period + 1; j <= i; j++) {
      const diff = closes[j] - mid;
      variance += diff * diff;
    }
    const sd = Math.sqrt(variance / period);
    const upper = mid + stdMult * sd;
    const lower = mid - stdMult * sd;
    const width = mid > 0 ? (upper - lower) / mid : 0;
    widths.push(width);

    const historySlice = widths.slice(-100);
    const avgWidth =
      historySlice.reduce((acc, w) => acc + w, 0) / historySlice.length;
    const belowOrEqual = historySlice.filter((w) => w <= width).length;
    const widthPercentile = (belowOrEqual / historySlice.length) * 100;

    results.push({
      mid,
      upper,
      lower,
      width,
      avgWidth,
      widthPercentile,
    });
  }
  return results;
}

export function calculateMacdSeries(closes: number[]): MacdResult[] {
  const e12 = emaSeries(closes, 12);
  const e26 = emaSeries(closes, 26);
  const macdLine = e12.map((val, idx) => val - e26[idx]);
  const signalLine = emaSeries(macdLine, 9);

  return macdLine.map((line, idx) => {
    const signal = signalLine[idx];
    const histogram = line - signal;
    const prevLine = idx > 0 ? macdLine[idx - 1] : line;
    const prevSignal = idx > 0 ? signalLine[idx - 1] : signal;
    const prevHistogram = idx > 0 ? prevLine - prevSignal : histogram;
    return {
      line,
      signal,
      histogram,
      prevLine,
      prevSignal,
      prevHistogram,
      improving: histogram > prevHistogram || (line > signal && line > prevLine),
    };
  });
}

export function calculateStochRsi(
  rsiValues: number[],
  period = 14
): number {
  const valid = rsiValues.filter((v) => Number.isFinite(v));
  if (valid.length < period) return 50;
  const recent = valid.slice(-period);
  const minRsi = Math.min(...recent);
  const maxRsi = Math.max(...recent);
  const current = recent[recent.length - 1];
  if (maxRsi === minRsi) return 50;
  return ((current - minRsi) / (maxRsi - minRsi)) * 100;
}

export function calculateAtrSeries(candles: Candle[], period = 14): number[] {
  const out = new Array<number>(candles.length).fill(NaN);
  if (candles.length <= period) return out;

  const trs: number[] = [candles[0].h - candles[0].l];
  for (let i = 1; i < candles.length; i++) {
    const c = candles[i];
    const prevClose = candles[i - 1].c;
    const tr = Math.max(
      c.h - c.l,
      Math.abs(c.h - prevClose),
      Math.abs(c.l - prevClose)
    );
    trs.push(tr);
  }

  let atr = 0;
  for (let i = 1; i <= period; i++) atr += trs[i];
  atr /= period;
  out[period] = atr;

  for (let i = period + 1; i < candles.length; i++) {
    atr = (atr * (period - 1) + trs[i]) / period;
    out[i] = atr;
  }
  return out;
}

export function calculateVwapSeries(candles: Candle[], window = 24): number[] {
  const out: number[] = [];
  for (let i = 0; i < candles.length; i++) {
    const start = Math.max(0, i - window + 1);
    let pv = 0;
    let vv = 0;
    for (let j = start; j <= i; j++) {
      const typical = (candles[j].h + candles[j].l + candles[j].c) / 3;
      pv += typical * candles[j].v;
      vv += candles[j].v;
    }
    out.push(vv > 0 ? pv / vv : candles[i].c);
  }
  return out;
}

export function calcIndicators(
  candles: Candle[],
  options: IndicatorOptions = {}
): IndicatorSnapshot {
  const rsiPeriod = options.rsiPeriod ?? 14;
  const bbPeriod = options.bbPeriod ?? 20;
  const bbStdDev = options.bbStdDev ?? 2;
  const stochPeriod = options.stochPeriod ?? 14;

  const closes = candles.map((c) => c.c);
  const last = candles[candles.length - 1];
  const prev = candles[candles.length - 2] ?? last;

  const rsiArr = rsiSeries(closes, rsiPeriod);
  const rsi = rsiArr[rsiArr.length - 1];
  const prevRsi = rsiArr[rsiArr.length - 2] ?? rsi;
  const stochRsi = calculateStochRsi(rsiArr, stochPeriod);

  const bbSeries = calculateBollingerSeries(closes, bbPeriod, bbStdDev);
  const bollinger = bbSeries[bbSeries.length - 1];

  const macdArr = calculateMacdSeries(closes);
  const macd = macdArr[macdArr.length - 1];

  const e9Arr = emaSeries(closes, 9);
  const e21Arr = emaSeries(closes, 21);
  const e50Arr = emaSeries(closes, 50);
  const e200Arr = candles.length >= 200 ? emaSeries(closes, 200) : [];

  const ema9 = e9Arr[e9Arr.length - 1];
  const ema9Prev = e9Arr[Math.max(0, e9Arr.length - 4)];
  const ema21 = e21Arr[e21Arr.length - 1];
  const ema21Prev = e21Arr[Math.max(0, e21Arr.length - 4)];
  const ema50 = e50Arr[e50Arr.length - 1];
  const ema200 = e200Arr.length ? e200Arr[e200Arr.length - 1] : NaN;

  const ema9SlopePct = ema9Prev > 0 ? ((ema9 - ema9Prev) / ema9Prev) * 100 : 0;
  const ema21SlopePct =
    ema21Prev > 0 ? ((ema21 - ema21Prev) / ema21Prev) * 100 : 0;

  const vwapArr = calculateVwapSeries(candles, 24);
  const vwap = vwapArr[vwapArr.length - 1];

  const atrArr = calculateAtrSeries(candles, 14);
  const atr = Number.isFinite(atrArr[atrArr.length - 1])
    ? atrArr[atrArr.length - 1]
    : Math.max(last.h - last.l, last.c * 0.005);
  const atrPct = last.c > 0 ? (atr / last.c) * 100 : 0;

  const priorCandles = candles.slice(0, -1);
  const volAvg20 = sma(
    priorCandles.map((c) => c.v),
    Math.min(20, priorCandles.length)
  );
  const volAvg50 = sma(
    priorCandles.map((c) => c.v),
    Math.min(50, priorCandles.length)
  );
  const volumeRatio20 = volAvg20 > 0 ? last.v / volAvg20 : 1;
  const volumeRatio50 = volAvg50 > 0 ? last.v / volAvg50 : volumeRatio20;

  const recent5Vol = sma(
    candles.slice(-5).map((c) => c.v),
    Math.min(5, candles.length)
  );
  const prev10Vol = sma(
    candles.slice(-15, -5).map((c) => c.v),
    Math.min(10, Math.max(1, candles.length - 5))
  );
  const volumeAccumulating =
    Number.isFinite(recent5Vol) &&
    Number.isFinite(prev10Vol) &&
    prev10Vol > 0 &&
    recent5Vol > prev10Vol * 1.12;

  const lookback20 = priorCandles.slice(-20);
  const support = lookback20.length
    ? Math.min(...lookback20.map((c) => c.l))
    : last.l;
  const resistance = lookback20.length
    ? Math.max(...lookback20.map((c) => c.h))
    : last.h;
  const lookback50 = priorCandles.slice(-50);
  const priorHigh = lookback50.length
    ? Math.max(...lookback50.map((c) => c.h))
    : resistance;

  const nearSupport =
    last.c > 0 && (last.c - support) / last.c <= 0.015 && last.c >= support * 0.992;
  const nearResistance =
    resistance > 0 &&
    last.c <= resistance &&
    (resistance - last.c) / resistance <= 0.018;

  const totalRange = Math.max(1e-12, last.h - last.l);
  const body = Math.abs(last.c - last.o);
  const lowerWick = Math.min(last.o, last.c) - last.l;
  const upperWick = last.h - Math.max(last.o, last.c);
  const upperWickRatio = upperWick / totalRange;

  const bullCandle =
    last.c > last.o && (last.c - last.l) / totalRange >= 0.6;
  const hammer =
    lowerWick > body * 1.5 && upperWick < totalRange * 0.25 && last.c >= last.l;
  const engulfing =
    prev.c < prev.o &&
    last.c > last.o &&
    last.c >= prev.o &&
    last.o <= prev.c;

  // Converging price structure: recent 10-bar range is tighter than preceding 10-bar range
  const recent10 = candles.slice(-10);
  const earlier10 = candles.slice(-20, -10);
  let convergingStructure = false;
  if (recent10.length >= 6 && earlier10.length >= 6) {
    const rHigh = Math.max(...recent10.map((c) => c.h));
    const rLow = Math.min(...recent10.map((c) => c.l));
    const eHigh = Math.max(...earlier10.map((c) => c.h));
    const eLow = Math.min(...earlier10.map((c) => c.l));
    const rRange = rHigh - rLow;
    const eRange = eHigh - eLow;
    convergingStructure = eRange > 0 && rRange < eRange * 0.85;
  }

  return {
    rsi: Number.isFinite(rsi) ? rsi : 50,
    prevRsi: Number.isFinite(prevRsi) ? prevRsi : 50,
    stochRsi: Number.isFinite(stochRsi) ? stochRsi : 50,
    bollinger,
    macd,
    ema9,
    ema21,
    ema50,
    ema200,
    ema9SlopePct,
    ema21SlopePct,
    vwap,
    atr,
    atrPct,
    volumeRatio20,
    volumeRatio50,
    volumeAccumulating,
    support,
    resistance,
    priorHigh,
    nearSupport,
    nearResistance,
    bullCandle,
    hammer,
    engulfing,
    upperWickRatio,
    convergingStructure,
    lastClose: last.c,
    lastHigh: last.h,
    lastLow: last.l,
    lastOpen: last.o,
    prevClose: prev.c,
    lastCloseTime: last.closeTime,
  };
}

export interface KeltnerPoint {
  mid: number;
  upper: number;
  lower: number;
  widthPct: number;
}

/**
 * Filters candles strictly to valid, closed historical bars.
 * Rejects NaN/zero price bars and any candle whose closeTime > nowMs.
 */
export function filterClosedCandles(
  candles: Candle[],
  nowMs = Date.now()
): Candle[] {
  if (!Array.isArray(candles)) return [];
  return candles.filter(
    (c) =>
      c &&
      Number.isFinite(c.openTime) &&
      Number.isFinite(c.closeTime) &&
      Number.isFinite(c.o) &&
      Number.isFinite(c.h) &&
      Number.isFinite(c.l) &&
      Number.isFinite(c.c) &&
      Number.isFinite(c.v) &&
      c.o > 0 &&
      c.h > 0 &&
      c.l > 0 &&
      c.c > 0 &&
      c.v >= 0 &&
      c.h >= c.l &&
      c.closeTime <= nowMs
  );
}

export function calculatePercentileRank(
  history: number[],
  currentVal: number
): number {
  const valid = history.filter((v) => Number.isFinite(v));
  if (valid.length === 0 || !Number.isFinite(currentVal)) return 50;
  const le = valid.filter((v) => v <= currentVal).length;
  return Number(((le / valid.length) * 100).toFixed(1));
}

export function calculateKeltnerSeries(
  candles: Candle[],
  emaPeriod = 20,
  atrPeriod = 14,
  atrMult = 1.5
): KeltnerPoint[] {
  if (!candles.length) return [];
  const closes = candles.map((c) => c.c);
  const emaMid = emaSeries(closes, emaPeriod);
  const atrArr = calculateAtrSeries(candles, atrPeriod);

  return candles.map((c, idx) => {
    const mid = emaMid[idx] ?? c.c;
    const atrVal = Number.isFinite(atrArr[idx])
      ? atrArr[idx]
      : Math.max(c.h - c.l, c.c * 0.005);
    const upper = mid + atrMult * atrVal;
    const lower = Math.max(0, mid - atrMult * atrVal);
    const widthPct = mid > 0 ? ((upper - lower) / mid) * 100 : 0;
    return { mid, upper, lower, widthPct };
  });
}

export function calculateAtrPctPercentile(
  candles: Candle[],
  period = 14,
  lookback = 100
): { currentAtrPct: number; atrPercentile: number; expandingFromLow: boolean } {
  if (candles.length < period + 2) {
    return { currentAtrPct: 0, atrPercentile: 50, expandingFromLow: false };
  }
  const atrArr = calculateAtrSeries(candles, period);
  const atrPcts: number[] = [];
  for (let i = 0; i < candles.length; i++) {
    if (Number.isFinite(atrArr[i]) && candles[i].c > 0) {
      atrPcts.push((atrArr[i] / candles[i].c) * 100);
    }
  }
  if (!atrPcts.length) {
    return { currentAtrPct: 0, atrPercentile: 50, expandingFromLow: false };
  }
  const history = atrPcts.slice(-lookback);
  const currentAtrPct = history[history.length - 1];
  const prevAtrPct = history[Math.max(0, history.length - 4)] ?? currentAtrPct;
  const atrPercentile = calculatePercentileRank(history, currentAtrPct);
  const recentMinPercentile =
    history.length >= 6
      ? calculatePercentileRank(
          history,
          Math.min(...history.slice(-6, -1))
        )
      : atrPercentile;

  const expandingFromLow =
    recentMinPercentile <= 30 && currentAtrPct > prevAtrPct * 1.08;

  return {
    currentAtrPct: Number(currentAtrPct.toFixed(3)),
    atrPercentile,
    expandingFromLow,
  };
}

export function calculateVolumeRatios(candles: Candle[]): {
  volumeRatio20: number;
  volumeRatio50: number;
  volumeRatio100: number;
} {
  if (candles.length < 2) {
    return { volumeRatio20: 1, volumeRatio50: 1, volumeRatio100: 1 };
  }
  const last = candles[candles.length - 1];
  const prior = candles.slice(0, -1).map((c) => c.v);
  const avg20 = sma(prior, Math.min(20, prior.length));
  const avg50 = sma(prior, Math.min(50, prior.length));
  const avg100 = sma(prior, Math.min(100, prior.length));
  return {
    volumeRatio20: avg20 > 0 ? last.v / avg20 : 1,
    volumeRatio50: avg50 > 0 ? last.v / avg50 : 1,
    volumeRatio100: avg100 > 0 ? last.v / avg100 : 1,
  };
}

function findSwingIndices(
  values: number[],
  kind: 'low' | 'high',
  leftRight = 2,
  maxLookback = 45
): number[] {
  const start = Math.max(leftRight, values.length - maxLookback);
  const end = values.length - 1;
  const pivots: number[] = [];

  // A pivot is not knowable until every right-side confirmation bar exists.
  for (let i = start; i <= end - leftRight; i++) {
    let isPivot = Number.isFinite(values[i]);
    for (let offset = 1; offset <= leftRight && isPivot; offset++) {
      const lIdx = i - offset;
      const rIdx = i + offset;
      if (lIdx < 0 || !Number.isFinite(values[lIdx]) || !Number.isFinite(values[rIdx])) {
        isPivot = false;
        break;
      }
      if (kind === 'low') {
        if (values[i] > values[lIdx] || values[i] > values[rIdx]) {
          isPivot = false;
          break;
        }
      } else if (values[i] < values[lIdx] || values[i] < values[rIdx]) {
        isPivot = false;
        break;
      }
    }
    if (isPivot) pivots.push(i);
  }
  return pivots;
}

function evaluateOscillatorDivergence(
  lows: number[],
  highs: number[],
  closes: number[],
  osc: number[]
): DivergenceDirection {
  const len = closes.length;
  if (len < 20 || osc.length !== len) return 'none';

  // Confirm strictly on last closed bar & nearby closed swing pivots
  const lastIdx = len - 1;
  const bullConfirmation = closes[lastIdx] >= closes[lastIdx - 1];
  const bearConfirmation = closes[lastIdx] <= closes[lastIdx - 1];

  const swingLows = findSwingIndices(lows, 'low', 2, 42);
  if (swingLows.length >= 2 && bullConfirmation) {
    const p1 = swingLows[swingLows.length - 2];
    const p2 = swingLows[swingLows.length - 1];
    if (
      lastIdx - p2 <= 6 &&
      p2 - p1 >= 4 &&
      Number.isFinite(osc[p1]) &&
      Number.isFinite(osc[p2])
    ) {
      // Regular Bullish: Price Lower Low, Oscillator Higher Low
      if (lows[p2] < lows[p1] * 0.999 && osc[p2] > osc[p1] + 1e-9) {
        return 'regular_bullish';
      }
      // Hidden Bullish: Price Higher Low, Oscillator Lower Low
      if (lows[p2] > lows[p1] * 1.001 && osc[p2] < osc[p1] - 1e-9) {
        return 'hidden_bullish';
      }
    }
  }

  const swingHighs = findSwingIndices(highs, 'high', 2, 42);
  if (swingHighs.length >= 2 && bearConfirmation) {
    const p1 = swingHighs[swingHighs.length - 2];
    const p2 = swingHighs[swingHighs.length - 1];
    if (
      lastIdx - p2 <= 6 &&
      p2 - p1 >= 4 &&
      Number.isFinite(osc[p1]) &&
      Number.isFinite(osc[p2])
    ) {
      // Regular Bearish: Price Higher High, Oscillator Lower High
      if (highs[p2] > highs[p1] * 1.001 && osc[p2] < osc[p1] - 1e-9) {
        return 'regular_bearish';
      }
      // Hidden Bearish: Price Lower High, Oscillator Higher High
      if (highs[p2] < highs[p1] * 0.999 && osc[p2] > osc[p1] + 1e-9) {
        return 'hidden_bearish';
      }
    }
  }

  return 'none';
}

/**
 * Detects Regular and Hidden Bullish/Bearish divergences on RSI, MACD histogram, and Volume
 * strictly across confirmed closed candles.
 */
export function calculateMomentumDivergences(
  candles: Candle[],
  rsiArrInput?: number[],
  macdArrInput?: MacdResult[],
  nowMs = Date.now()
): MomentumDivergenceDetail {
  const closed = filterClosedCandles(candles, nowMs);
  if (closed.length < 28) {
    return {
      rsiDivergence: 'none',
      macdDivergence: 'none',
      volumeDivergence: 'none',
      confirmedOnClosedCandle: false,
      bullishCount: 0,
      bearishCount: 0,
      labelsAr: [],
      labelsEn: [],
    };
  }

  const closes = closed.map((c) => c.c);
  const lows = closed.map((c) => c.l);
  const highs = closed.map((c) => c.h);
  // Preserve indicator alignment when the caller supplied arrays for the original
  // candle list and the last (still-open) candle is removed from the analysis.
  const closedSet = new Set(closed);
  const closedIndexes = candles.reduce<number[]>((indexes, candle, index) => {
    if (closedSet.has(candle)) indexes.push(index);
    return indexes;
  }, []);
  const alignedRsi =
    rsiArrInput?.length === candles.length
      ? closedIndexes.map((index) => rsiArrInput[index])
      : rsiArrInput?.length === closed.length
        ? rsiArrInput
        : undefined;
  const alignedMacd =
    macdArrInput?.length === candles.length
      ? closedIndexes.map((index) => macdArrInput[index])
      : macdArrInput?.length === closed.length
        ? macdArrInput
        : undefined;
  const rsiArr = alignedRsi ?? rsiSeries(closes, 14);
  const macdArr = alignedMacd ?? calculateMacdSeries(closes);
  const macdHist = macdArr.map((m) => m.histogram);

  const rsiDivergence = evaluateOscillatorDivergence(lows, highs, closes, rsiArr);
  const macdDivergence = evaluateOscillatorDivergence(lows, highs, closes, macdHist);

  // Volume divergence: rising 5-bar accumulation volume into flat/higher low price vs declining volume into higher high
  let volumeDivergence: MomentumDivergenceDetail['volumeDivergence'] = 'none';
  const recent6 = closed.slice(-6);
  const prev12 = closed.slice(-18, -6);
  const avgVolRecent = sma(recent6.map((c) => c.v), recent6.length);
  const avgVolPrev = sma(prev12.map((c) => c.v), prev12.length);
  const recentPriceReturn =
    closed[closed.length - 6].c > 0
      ? ((closed[closed.length - 1].c - closed[closed.length - 6].c) /
          closed[closed.length - 6].c) *
        100
      : 0;

  if (avgVolPrev > 0) {
    const takerRatioRecent =
      recent6.reduce((s, c) => s + (c.takerBuyVol ?? c.v * 0.5), 0) /
      Math.max(1e-9, recent6.reduce((s, c) => s + c.v, 0));

    if (
      avgVolRecent >= avgVolPrev * 1.18 &&
      recentPriceReturn <= 1.8 &&
      recentPriceReturn >= -2.8 &&
      takerRatioRecent >= 0.52 &&
      closed[closed.length - 1].c >= closed[closed.length - 2].c
    ) {
      volumeDivergence = 'bullish_accumulation';
    } else if (
      recentPriceReturn >= 4.0 &&
      avgVolRecent < avgVolPrev * 0.78 &&
      closed[closed.length - 1].c <= closed[closed.length - 2].c
    ) {
      volumeDivergence = 'bearish_exhaustion';
    }
  }

  let bullishCount = 0;
  let bearishCount = 0;
  const labelsAr: string[] = [];
  const labelsEn: string[] = [];

  const describeDir = (
    name: string,
    dir: DivergenceDirection
  ) => {
    if (dir === 'regular_bullish') {
      bullishCount++;
      labelsAr.push(`انحراف ${name} إيجابي عادي (مؤكد بالإغلاق)`);
      labelsEn.push(`${name} Regular Bullish Divergence (Closed-Candle Confirmed)`);
    } else if (dir === 'hidden_bullish') {
      bullishCount++;
      labelsAr.push(`انحراف ${name} إيجابي مخفي (استمرارية)`);
      labelsEn.push(`${name} Hidden Bullish Divergence`);
    } else if (dir === 'regular_bearish') {
      bearishCount++;
      labelsAr.push(`انحراف ${name} سلبي عادي`);
      labelsEn.push(`${name} Regular Bearish Divergence`);
    } else if (dir === 'hidden_bearish') {
      bearishCount++;
      labelsAr.push(`انحراف ${name} سلبي مخفي`);
      labelsEn.push(`${name} Hidden Bearish Divergence`);
    }
  };

  describeDir('RSI', rsiDivergence);
  describeDir('MACD', macdDivergence);

  if (volumeDivergence === 'bullish_accumulation') {
    bullishCount++;
    labelsAr.push('انحراف حجم إيجابي (تصاعد سيولة الشراء مع ثبات السعر)');
    labelsEn.push('Bullish Volume Divergence (Rising buy volume on flat price)');
  } else if (volumeDivergence === 'bearish_exhaustion') {
    bearishCount++;
    labelsAr.push('انحراف حجم سلبي (صعود السعر على تراجع السيولة)');
    labelsEn.push('Bearish Volume Divergence (Rising price on fading volume)');
  }

  return {
    rsiDivergence,
    macdDivergence,
    volumeDivergence,
    confirmedOnClosedCandle: bullishCount > 0 || bearishCount > 0,
    bullishCount,
    bearishCount,
    labelsAr,
    labelsEn,
  };
}
