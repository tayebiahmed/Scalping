import type {
  BollingerResult,
  Candle,
  IndicatorSnapshot,
  MacdResult,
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
