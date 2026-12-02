import { createDefaultSettings } from './defaultSettings.ts';
import { calcIndicators, rsiSeries } from './indicators.ts';
import { computeSignalReliability, computeUnifiedScore } from './scoring.ts';
import {
  buildTimeframeBiasRow,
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
} from './strategies.ts';
import type {
  AnalystEntryZonePlan,
  AnalystFullReport,
  BinanceTicker24h,
  BookTickerSnapshot,
  Candle,
  ExplosionConfig,
  FibonacciAnalysis,
  FibonacciLevelItem,
  IndicatorSnapshot,
  MarketStructureAnalysis,
  RsiDivergenceInfo,
  Timeframe,
  TimeframeBiasRow,
  VolumeProfileSummary,
} from './types.ts';

function pctDiff(target: number, base: number): number {
  if (!Number.isFinite(base) || base <= 0) return 0;
  return Number((((target - base) / base) * 100).toFixed(2));
}

export function computeAdx(
  candles: Candle[],
  period = 14
): { adx: number; plusDi: number; minusDi: number } {
  if (candles.length < period * 2 + 2) {
    return { adx: 18, plusDi: 20, minusDi: 20 };
  }

  const trList: number[] = [];
  const plusDmList: number[] = [];
  const minusDmList: number[] = [];

  for (let i = 1; i < candles.length; i++) {
    const cur = candles[i];
    const prev = candles[i - 1];
    const upMove = cur.h - prev.h;
    const downMove = prev.l - cur.l;
    const tr = Math.max(
      cur.h - cur.l,
      Math.abs(cur.h - prev.c),
      Math.abs(cur.l - prev.c)
    );
    trList.push(tr);
    plusDmList.push(upMove > downMove && upMove > 0 ? upMove : 0);
    minusDmList.push(downMove > upMove && downMove > 0 ? downMove : 0);
  }

  let smoothTr = trList.slice(0, period).reduce((a, b) => a + b, 0);
  let smoothPlus = plusDmList.slice(0, period).reduce((a, b) => a + b, 0);
  let smoothMinus = minusDmList.slice(0, period).reduce((a, b) => a + b, 0);

  const dxValues: number[] = [];
  let lastPlusDi = 0;
  let lastMinusDi = 0;

  for (let i = period; i < trList.length; i++) {
    smoothTr = smoothTr - smoothTr / period + trList[i];
    smoothPlus = smoothPlus - smoothPlus / period + plusDmList[i];
    smoothMinus = smoothMinus - smoothMinus / period + minusDmList[i];

    const plusDi = smoothTr > 0 ? (smoothPlus / smoothTr) * 100 : 0;
    const minusDi = smoothTr > 0 ? (smoothMinus / smoothTr) * 100 : 0;
    lastPlusDi = plusDi;
    lastMinusDi = minusDi;
    const diSum = plusDi + minusDi;
    const dx = diSum > 0 ? (Math.abs(plusDi - minusDi) / diSum) * 100 : 0;
    dxValues.push(dx);
  }

  if (dxValues.length < period) {
    const avg = dxValues.length
      ? dxValues.reduce((a, b) => a + b, 0) / dxValues.length
      : 18;
    return {
      adx: Number(avg.toFixed(1)),
      plusDi: Number(lastPlusDi.toFixed(1)),
      minusDi: Number(lastMinusDi.toFixed(1)),
    };
  }

  let adx = dxValues.slice(0, period).reduce((a, b) => a + b, 0) / period;
  for (let i = period; i < dxValues.length; i++) {
    adx = (adx * (period - 1) + dxValues[i]) / period;
  }

  return {
    adx: Number(adx.toFixed(1)),
    plusDi: Number(lastPlusDi.toFixed(1)),
    minusDi: Number(lastMinusDi.toFixed(1)),
  };
}

export function computeMarketStructure(
  candles: Candle[],
  ind: IndicatorSnapshot
): MarketStructureAnalysis {
  const window = candles.slice(-90);
  const pivotHighs: number[] = [];
  const pivotLows: number[] = [];

  for (let i = 2; i < window.length - 2; i++) {
    const c = window[i];
    if (
      c.h > window[i - 1].h &&
      c.h > window[i - 2].h &&
      c.h >= window[i + 1].h &&
      c.h >= window[i + 2].h
    ) {
      pivotHighs.push(c.h);
    }
    if (
      c.l < window[i - 1].l &&
      c.l < window[i - 2].l &&
      c.l <= window[i + 1].l &&
      c.l <= window[i + 2].l
    ) {
      pivotLows.push(c.l);
    }
  }

  const { adx, plusDi, minusDi } = computeAdx(candles, 14);
  const lastPrice = ind.lastClose;

  let regime: MarketStructureAnalysis['regime'] = 'range_compression';
  const hhHl =
    pivotHighs.length >= 2 &&
    pivotLows.length >= 2 &&
    pivotHighs[pivotHighs.length - 1] > pivotHighs[pivotHighs.length - 2] &&
    pivotLows[pivotLows.length - 1] >= pivotLows[pivotLows.length - 2] * 0.996;
  const lhLl =
    pivotHighs.length >= 2 &&
    pivotLows.length >= 2 &&
    pivotHighs[pivotHighs.length - 1] < pivotHighs[pivotHighs.length - 2] &&
    pivotLows[pivotLows.length - 1] < pivotLows[pivotLows.length - 2];

  if (hhHl || (ind.ema9 > ind.ema21 && ind.ema21 > ind.ema50 && plusDi > minusDi)) {
    regime = 'bullish_hh_hl';
  } else if (lhLl || (ind.ema9 < ind.ema21 && ind.ema21 < ind.ema50 && minusDi > plusDi)) {
    regime = 'bearish_lh_ll';
  }

  const regimeAr =
    regime === 'bullish_hh_hl'
      ? 'هيكل صاعد (قمم وقيعان متصاعدة HH/HL)'
      : regime === 'bearish_lh_ll'
        ? 'هيكل هابط (قمم وقيعان متناقصة LH/LL)'
        : 'نطاق عرضي / تجميع وانضغاط سعري';
  const regimeEn =
    regime === 'bullish_hh_hl'
      ? 'Bullish Structure (Higher Highs / Higher Lows)'
      : regime === 'bearish_lh_ll'
        ? 'Bearish Structure (Lower Highs / Lower Lows)'
        : 'Range Accumulation / Volatility Compression';

  const recentSwingHigh = pivotHighs.length
    ? pivotHighs[pivotHighs.length - 1]
    : ind.resistance;
  const bosDetected = lastPrice > recentSwingHigh && ind.volumeRatio20 >= 1.25;

  const bosLabelAr = bosDetected
    ? 'تم رصد كسر هيكل صاعد (Break of Structure) بإغلاق مؤكد'
    : lastPrice >= recentSwingHigh * 0.985
      ? 'السعر يضغط مباشرة أسفل قمة الهيكل (قريب من BoS)'
      : 'لا يوجد كسر هيكل صاعد مؤكد بعد';
  const bosLabelEn = bosDetected
    ? 'Bullish Break of Structure (BoS) confirmed on closed candle'
    : lastPrice >= recentSwingHigh * 0.985
      ? 'Price coiling right beneath swing high (pre-BoS test)'
      : 'No confirmed bullish Break of Structure yet';

  const trendStrengthAr =
    adx >= 30
      ? `اتجاه قوي (${adx})`
      : adx >= 20
        ? `اتجاه ناشئ معتدل (${adx})`
        : `سوق عرضي / ضعيف الاتجاه (${adx})`;
  const trendStrengthEn =
    adx >= 30
      ? `Strong Trend (ADX ${adx})`
      : adx >= 20
        ? `Developing Trend (ADX ${adx})`
        : `Sideways / Weak Trend (ADX ${adx})`;

  const sortedSupports = [
    ...pivotLows.filter((p) => p < lastPrice),
    ind.support,
    Math.min(...window.map((c) => c.l)),
  ].sort((a, b) => b - a);
  const sortedRes = [
    ...pivotHighs.filter((p) => p > lastPrice),
    ind.resistance,
    Math.max(...window.map((c) => c.h)),
  ].sort((a, b) => a - b);

  const majorSupport = sortedSupports[0] || ind.support;
  const secondarySupport =
    sortedSupports.find((p) => p < majorSupport * 0.988) || majorSupport * 0.975;
  const majorResistance = sortedRes[0] || ind.resistance;
  const secondaryResistance =
    sortedRes.find((p) => p > majorResistance * 1.012) || majorResistance * 1.035;

  return {
    regime,
    regimeAr,
    regimeEn,
    adx,
    plusDi,
    minusDi,
    trendStrengthAr,
    trendStrengthEn,
    bosDetected,
    bosLabelAr,
    bosLabelEn,
    majorSupport,
    majorResistance,
    secondarySupport,
    secondaryResistance,
  };
}

export function computeFibonacciAnalysis(
  candles: Candle[],
  currentPrice: number
): FibonacciAnalysis {
  const lookback = candles.slice(-100);
  const swingLow = Math.min(...lookback.map((c) => c.l));
  const swingHigh = Math.max(...lookback.map((c) => c.h));
  const span = Math.max(1e-12, swingHigh - swingLow);
  const rangePct = Number(((span / Math.max(1e-12, swingLow)) * 100).toFixed(2));
  const positionInRangePct = Math.max(
    0,
    Math.min(100, Number((((currentPrice - swingLow) / span) * 100).toFixed(1)))
  );

  const retRatios = [
    { ratio: 0.236, label: '0.236' },
    { ratio: 0.382, label: '0.382' },
    { ratio: 0.5, label: '0.500 EQ' },
    { ratio: 0.618, label: '0.618 Golden' },
    { ratio: 0.786, label: '0.786 Deep' },
  ];

  const retracements: FibonacciLevelItem[] = retRatios.map((r) => {
    const price = swingHigh - span * r.ratio;
    return {
      ratio: r.ratio,
      label: r.label,
      price,
      distancePct: pctDiff(price, currentPrice),
    };
  });

  const extRatios = [
    { ratio: 1.272, label: '1.272 Ext' },
    { ratio: 1.618, label: '1.618 Golden Ext' },
  ];

  const extensions: FibonacciLevelItem[] = extRatios.map((r) => {
    const price = swingLow + span * r.ratio;
    return {
      ratio: r.ratio,
      label: r.label,
      price,
      distancePct: pctDiff(price, currentPrice),
    };
  });

  let zoneAr = 'منطقة التوازن السعري (0.382 – 0.618)';
  let zoneEn = 'Equilibrium Zone (0.382 – 0.618)';
  if (positionInRangePct <= 38.2) {
    zoneAr = 'منطقة الخصم السعري / التجميع العميق (Discount <= 0.618)';
    zoneEn = 'Discount / Deep Value Zone (<= 0.618 Retrace)';
  } else if (positionInRangePct >= 78.6) {
    zoneAr = 'منطقة القمة / ما قبل اختراق السوينغ (Premium >= 0.786)';
    zoneEn = 'Premium / Swing High Resistance Zone';
  }

  return {
    swingHigh,
    swingLow,
    rangePct,
    positionInRangePct,
    zoneAr,
    zoneEn,
    retracements,
    extensions,
  };
}

export function computeVolumeProfile(
  candles: Candle[],
  ind: IndicatorSnapshot
): VolumeProfileSummary {
  const slice = candles.slice(-90);
  const low = Math.min(...slice.map((c) => c.l));
  const high = Math.max(...slice.map((c) => c.h));
  const bins = 24;
  const step = Math.max(1e-12, (high - low) / bins);
  const bucketVol = new Array<number>(bins).fill(0);

  for (const c of slice) {
    const typical = (c.h + c.l + c.c) / 3;
    const idx = Math.min(bins - 1, Math.max(0, Math.floor((typical - low) / step)));
    bucketVol[idx] += c.v;
  }

  let pocIdx = 0;
  let totalVol = 0;
  for (let i = 0; i < bins; i++) {
    totalVol += bucketVol[i];
    if (bucketVol[i] > bucketVol[pocIdx]) pocIdx = i;
  }

  const pocPrice = low + (pocIdx + 0.5) * step;

  // Approximate 70% Value Area expanding outward from POC
  let vaVol = bucketVol[pocIdx];
  let loIdx = pocIdx;
  let hiIdx = pocIdx;
  const targetVa = totalVol * 0.7;
  while (vaVol < targetVa && (loIdx > 0 || hiIdx < bins - 1)) {
    const leftVol = loIdx > 0 ? bucketVol[loIdx - 1] : -1;
    const rightVol = hiIdx < bins - 1 ? bucketVol[hiIdx + 1] : -1;
    if (rightVol >= leftVol && hiIdx < bins - 1) {
      hiIdx++;
      vaVol += bucketVol[hiIdx];
    } else if (loIdx > 0) {
      loIdx--;
      vaVol += bucketVol[loIdx];
    } else {
      break;
    }
  }

  const valueAreaLow = low + loIdx * step;
  const valueAreaHigh = low + (hiIdx + 1) * step;

  // VWAP standard deviation approximation using recent 24 bars
  const recent24 = slice.slice(-24);
  const meanSq =
    recent24.reduce((acc, c) => acc + Math.pow(c.c - ind.vwap, 2), 0) /
    Math.max(1, recent24.length);
  const stdDev = Math.sqrt(meanSq);

  return {
    pocPrice,
    valueAreaHigh,
    valueAreaLow,
    vwap: ind.vwap,
    vwapUpper1: ind.vwap + stdDev,
    vwapLower1: Math.max(0, ind.vwap - stdDev),
    priceVsPocPct: pctDiff(ind.lastClose, pocPrice),
  };
}

export function detectRsiDivergence(candles: Candle[]): RsiDivergenceInfo {
  if (candles.length < 40) {
    return {
      type: 'none',
      labelAr: 'لا يوجد دايفرجنس واضح',
      labelEn: 'No clear divergence',
    };
  }
  const closes = candles.map((c) => c.c);
  const rsis = rsiSeries(closes, 14);
  const n = candles.length;
  const recentStart = Math.max(20, n - 28);
  const midPoint = Math.floor((recentStart + n) / 2);

  // Split into earlier half & recent half to compare swing lows/highs safely
  let prevLowPrice = Infinity;
  let prevLowRsi = 50;
  let curLowPrice = Infinity;
  let curLowRsi = 50;

  let prevHighPrice = -Infinity;
  let prevHighRsi = 50;
  let curHighPrice = -Infinity;
  let curHighRsi = 50;

  for (let i = recentStart; i < midPoint; i++) {
    if (candles[i].l < prevLowPrice) {
      prevLowPrice = candles[i].l;
      prevLowRsi = rsis[i];
    }
    if (candles[i].h > prevHighPrice) {
      prevHighPrice = candles[i].h;
      prevHighRsi = rsis[i];
    }
  }
  for (let i = midPoint; i < n; i++) {
    if (candles[i].l < curLowPrice) {
      curLowPrice = candles[i].l;
      curLowRsi = rsis[i];
    }
    if (candles[i].h > curHighPrice) {
      curHighPrice = candles[i].h;
      curHighRsi = rsis[i];
    }
  }

  if (curLowPrice < prevLowPrice * 0.995 && curLowRsi > prevLowRsi + 3.5 && curLowRsi < 52) {
    return {
      type: 'bullish_regular',
      labelAr: 'دايفرجنس إيجابي صاعد (RSI يرتفع رغم هبوط القاع)',
      labelEn: 'Bullish RSI Divergence (Higher RSI Low vs Lower Price Low)',
    };
  }
  if (curHighPrice > prevHighPrice * 1.005 && curHighRsi < prevHighRsi - 4 && curHighRsi > 58) {
    return {
      type: 'bearish_regular',
      labelAr: 'دايفرجنس سلبي تحذيري (تباطؤ زخم RSI عند القمة)',
      labelEn: 'Bearish RSI Divergence (Lower RSI High vs Higher Price High)',
    };
  }

  return {
    type: 'none',
    labelAr: 'الزخم متوافق مع حركة السعر بدون انحراف',
    labelEn: 'RSI momentum aligned with price action',
  };
}

export interface BuildAnalystInput {
  ticker: BinanceTicker24h;
  book?: BookTickerSnapshot;
  focusTimeframe: Timeframe;
  candlesByTf: Partial<Record<Timeframe, Candle[]>>;
  explosionConfig?: ExplosionConfig;
}

export function buildAnalystReport(input: BuildAnalystInput): AnalystFullReport {
  const { ticker, book, focusTimeframe, candlesByTf } = input;
  const explosionConfig = input.explosionConfig || createDefaultSettings().explosionConfig;
  const focusCandles =
    candlesByTf[focusTimeframe] ||
    candlesByTf['1h'] ||
    candlesByTf['15m'] ||
    candlesByTf['5m'] ||
    [];
  const scalpCandles = candlesByTf['5m'] || focusCandles;
  const confirmTf: Timeframe =
    focusTimeframe === '5m'
      ? '15m'
      : focusTimeframe === '15m'
        ? '1h'
        : focusTimeframe === '1h'
          ? '4h'
          : '1d';
  const confirmCandles = candlesByTf[confirmTf] || candlesByTf['4h'] || focusCandles;
  const dailyCandles = candlesByTf['1d'] || confirmCandles;

  const focusInd = calcIndicators(focusCandles);
  const confirmInd = calcIndicators(confirmCandles);
  const scalpInd = calcIndicators(scalpCandles);
  const dailyInd = calcIndicators(dailyCandles);

  const earlyDetection = evaluateEarlyDetection(
    focusCandles,
    focusTimeframe,
    focusInd,
    confirmTf,
    confirmInd
  );
  const expInd = calcIndicators(focusCandles, {
    bbPeriod: explosionConfig.bbPeriod,
    bbStdDev: explosionConfig.bbStdDev,
    stochPeriod: explosionConfig.stochPeriod,
  });
  const explosion = evaluateExplosion(expInd, {
    ...explosionConfig,
    timeframe: focusTimeframe,
  });
  const preBreakout = evaluatePreBreakout(focusCandles, focusInd, focusTimeframe);
  const momentum = evaluateMomentum(focusCandles, focusInd, focusTimeframe);
  const scalping = evaluateScalping(scalpInd, '5m');
  const scalpingExplosion = evaluateScalpingExplosion(scalpCandles, scalpInd, '5m');
  const breakout = evaluateBreakout(focusCandles, focusInd, focusTimeframe);

  const mtfTfs: Timeframe[] = ['5m', '15m', '1h', '4h', '1d'];
  const extraRows: TimeframeBiasRow[] = mtfTfs
    .filter((tf) => Boolean(candlesByTf[tf]?.length))
    .map((tf) => buildTimeframeBiasRow(tf, calcIndicators(candlesByTf[tf]!)));

  const mtf = evaluateMultiTimeframe(
    focusTimeframe,
    confirmTf,
    focusInd,
    confirmInd,
    extraRows
  );

  const unified = computeUnifiedScore({
    quoteVolume24h: ticker.quoteVolume,
    primaryIndicators: focusInd,
    scalpingExplosion,
    earlyDetection,
    explosion,
    preBreakout,
    momentum,
    scalping,
    breakout,
    mtf,
  });

  const ignition = evaluateIgnitionConfluence({
    scalpCandles,
    scalpInd,
    primaryInd: focusInd,
    scalpingExplosion,
    scalping,
    preBreakout,
    earlyDetection,
    explosion,
    momentum,
    breakout,
    mtf,
    livePrice: ticker.lastPrice,
    entryPrice: unified.referenceLevels.entryPrice,
    referenceLevels: unified.referenceLevels,
    book,
  });

  const pumpCandidate = evaluatePumpCandidate({
    candles: focusCandles,
    ind: focusInd,
    confirmInd,
    timeframe: focusTimeframe,
    preBreakout,
    earlyDetection,
    priceChange24hPct: ticker.priceChangePercent,
    takerBuyPct: ignition.takerBuyPct,
    tradesSurgeRatio: ignition.tradesSurgeRatio,
  });

  const investmentOutlook = evaluateInvestmentOutlook(
    dailyCandles,
    dailyInd,
    ticker.quoteVolume
  );

  const reliability = computeSignalReliability({
    totalScore: unified.totalScore,
    quoteVolume24h: ticker.quoteVolume,
    riskLevel: unified.riskLevel,
    riskRewardRatio: unified.referenceLevels.riskRewardRatio,
    rsi: focusInd.rsi,
    mtfAligned: mtf.aligned,
    mtfScore: mtf.score,
    failedBreakout:
      earlyDetection.classification === 'Failed Breakout' ||
      breakout.phase === 'false_breakout_risk',
    alignedStrategiesCount: ignition.alignedStrategiesCount,
    takerBuyPct: ignition.takerBuyPct,
    spreadPct: ignition.spreadPct,
    lateChasing: ignition.stage === 'late_chasing',
  });

  const structure = computeMarketStructure(focusCandles, focusInd);
  const fibonacci = computeFibonacciAnalysis(focusCandles, ticker.lastPrice);
  const volumeProfile = computeVolumeProfile(focusCandles, focusInd);
  const divergence = detectRsiDivergence(focusCandles);

  // Build 3 distinct Entry & Exit Playbooks
  const atrSafe = Math.max(focusInd.atr, ticker.lastPrice * 0.005);
  const fib50 =
    fibonacci.retracements.find((r) => r.ratio === 0.5)?.price ||
    focusInd.ema21;
  const fib618 =
    fibonacci.retracements.find((r) => r.ratio === 0.618)?.price ||
    structure.majorSupport;

  const pullbackLow = Math.min(fib618, volumeProfile.pocPrice, focusInd.ema21);
  const pullbackHigh = Math.max(fib50, focusInd.vwap);
  const pbLowBounded = Math.max(structure.majorSupport * 0.995, Math.min(pullbackLow, ticker.lastPrice));
  const pbHighBounded = Math.min(ticker.lastPrice * 1.002, Math.max(pbLowBounded * 1.004, pullbackHigh));
  const pbEntry = (pbLowBounded + pbHighBounded) / 2;
  const pbSl = Math.max(0, Math.min(structure.majorSupport * 0.992, pbEntry - atrSafe * 1.2));
  const pbTp1 = pbEntry + atrSafe * 1.3;
  const pbTp2 = Math.max(structure.majorResistance, pbEntry + atrSafe * 2.2);
  const pbTp3 = pbEntry + atrSafe * 3.2;
  const pbRr = Number(
    ((pbTp2 - pbEntry) / Math.max(1e-12, pbEntry - pbSl)).toFixed(2)
  );

  const brkTrigger = Math.max(structure.majorResistance, focusInd.bollinger.upper * 0.998);
  const brkEntryLow = brkTrigger * 0.999;
  const brkEntryHigh = brkTrigger * 1.004;
  const brkOptimal = brkTrigger * 1.0015;
  const brkSl = Math.max(0, brkOptimal - atrSafe * 1.15);
  const brkTp1 = brkOptimal + atrSafe * 1.2;
  const brkTp2 = brkOptimal + atrSafe * 2.1;
  const brkTp3 = Math.max(fibonacci.extensions[0]?.price || brkOptimal * 1.04, brkOptimal + atrSafe * 3.0);
  const brkRr = Number(
    ((brkTp2 - brkOptimal) / Math.max(1e-12, brkOptimal - brkSl)).toFixed(2)
  );

  const scalpAtr = Math.max(scalpInd.atr, ticker.lastPrice * 0.003);
  const scalpLow = Math.min(scalpInd.vwap, scalpInd.ema21);
  const scalpHigh = Math.max(scalpInd.ema9, ticker.lastPrice);
  const scalpOptimal = (scalpLow + scalpHigh) / 2;
  const scalpSl = Math.max(0, scalpOptimal - scalpAtr * 1.1);
  const scalpTp1 = scalpOptimal + scalpAtr * 1.0;
  const scalpTp2 = scalpOptimal + scalpAtr * 1.8;
  const scalpTp3 = scalpOptimal + scalpAtr * 2.6;
  const scalpRr = Number(
    ((scalpTp2 - scalpOptimal) / Math.max(1e-12, scalpOptimal - scalpSl)).toFixed(2)
  );

  const entryPlans: AnalystEntryZonePlan[] = [
    {
      id: 'pullback_golden',
      titleAr: 'خطة الدخول بالارتداد (EMA21 / VWAP / فيبوناتشي)',
      titleEn: 'Pullback / Golden Pocket Plan',
      entryLow: pbLowBounded,
      entryHigh: pbHighBounded,
      optimalEntry: pbEntry,
      stopLoss: pbSl,
      tp1: pbTp1,
      tp2: pbTp2,
      tp3: pbTp3,
      riskRewardRatio: pbRr,
      conditionAr: 'ثبات السعر أعلى الدعم الهيكلي مع تراجع حجم البيع',
      conditionEn: 'Price holds above structural support with fading sell pressure',
    },
    {
      id: 'ignition_breakout',
      titleAr: 'خطة اختراق المقاومة المؤكد (Breakout)',
      titleEn: 'Confirmed Resistance Breakout Plan',
      entryLow: brkEntryLow,
      entryHigh: brkEntryHigh,
      optimalEntry: brkOptimal,
      stopLoss: brkSl,
      tp1: brkTp1,
      tp2: brkTp2,
      tp3: brkTp3,
      riskRewardRatio: brkRr,
      conditionAr: 'إغلاق شمعة أعلى المقاومة مع حجم تداول يفوق 1.5x المتوسط',
      conditionEn: 'Closed candle above resistance with volume > 1.5x average',
    },
    {
      id: 'scalp_vwap',
      titleAr: 'خطة السكالبينغ السريع (5m VWAP / EMA9)',
      titleEn: 'Intraday Scalp Plan (5m VWAP / EMA9)',
      entryLow: scalpLow,
      entryHigh: scalpHigh,
      optimalEntry: scalpOptimal,
      stopLoss: scalpSl,
      tp1: scalpTp1,
      tp2: scalpTp2,
      tp3: scalpTp3,
      riskRewardRatio: scalpRr,
      conditionAr: 'سيطرة المشتري (Taker Buy > 54%) والبقاء أعلى VWAP',
      conditionEn: 'Buyer taker dominance (> 54%) while holding above 5m VWAP',
    },
  ];

  // Overall Analyst Bias & Verdict
  let bias: AnalystFullReport['bias'] = 'neutral';
  if (
    structure.regime === 'bullish_hh_hl' &&
    reliability.reliabilityScore >= 65 &&
    mtf.aligned
  ) {
    bias = 'bullish';
  } else if (
    structure.regime === 'bearish_lh_ll' &&
    focusInd.rsi < 45 &&
    !mtf.aligned
  ) {
    bias = 'bearish';
  }

  const biasLabelAr =
    bias === 'bullish'
      ? 'تحيز فني إيجابي (شرائي مؤهل)'
      : bias === 'bearish'
        ? 'تحيز فني سلبي (انتظار وتجنب المخاطرة)'
        : 'وضع محايد / مراقبة وتجميع';
  const biasLabelEn =
    bias === 'bullish'
      ? 'Constructive Bullish Bias'
      : bias === 'bearish'
        ? 'Defensive / Bearish Bias'
        : 'Neutral / Consolidation Watch';

  const verdictTitleAr = `${reliability.reliabilityLabelAr} (${reliability.reliabilityScore}%) · ${structure.regimeAr}`;
  const verdictTitleEn = `${reliability.reliabilityLabelEn} (${reliability.reliabilityScore}%) · ${structure.regimeEn}`;

  const verdictSummaryAr = `تُظهر ${ticker.symbol} على إطار ${focusTimeframe} توافق ${ignition.alignedStrategiesCount}/8 استراتيجيات مع ${mtf.aligned ? 'تطابق تام متعدد الأطر الزمنية' : 'حاجة لتأكيد الأطر الأعلى'}. نقطة التحكم الحجمية (POC) عند $${volumeProfile.pocPrice.toPrecision(5)} ومستوى فيبوناتشي الحالي عند ${fibonacci.positionInRangePct}% من المدى.`;
  const verdictSummaryEn = `${ticker.symbol} on ${focusTimeframe} shows ${ignition.alignedStrategiesCount}/8 aligned engines with ${mtf.aligned ? 'full MTF alignment' : 'mixed higher-timeframe confirmation'}. High-volume POC sits at $${volumeProfile.pocPrice.toPrecision(5)} with price at ${fibonacci.positionInRangePct}% of the swing range.`;

  const strengthsAr = Array.from(
    new Set([
      ...unified.appearanceReasonsAr,
      ...ignition.reasonsAr,
      ...(divergence.type === 'bullish_regular' ? [divergence.labelAr] : []),
      ...(structure.bosDetected ? [structure.bosLabelAr] : []),
    ])
  ).slice(0, 6);

  const strengthsEn = Array.from(
    new Set([
      ...unified.appearanceReasonsEn,
      ...ignition.reasonsEn,
      ...(divergence.type === 'bullish_regular' ? [divergence.labelEn] : []),
      ...(structure.bosDetected ? [structure.bosLabelEn] : []),
    ])
  ).slice(0, 6);

  const risksAr = Array.from(
    new Set([
      ...unified.negativeFactorsAr,
      ...ignition.warningsAr,
      ...(divergence.type === 'bearish_regular' ? [divergence.labelAr] : []),
    ])
  ).slice(0, 6);

  const risksEn = Array.from(
    new Set([
      ...unified.negativeFactorsEn,
      ...ignition.warningsEn,
      ...(divergence.type === 'bearish_regular' ? [divergence.labelEn] : []),
    ])
  ).slice(0, 6);

  return {
    symbol: ticker.symbol,
    baseAsset: ticker.baseAsset,
    focusTimeframe,
    analyzedAt: Date.now(),
    price: ticker.lastPrice,
    priceChangePercent: ticker.priceChangePercent,
    high24h: ticker.highPrice,
    low24h: ticker.lowPrice,
    quoteVolume: ticker.quoteVolume,
    volume24h: ticker.volume,
    binanceUrl: `https://www.binance.com/en/trade/${ticker.baseAsset}_${ticker.quoteAsset}?type=spot`,
    totalScore: unified.totalScore,
    reliabilityScore: reliability.reliabilityScore,
    reliabilityTier: reliability.reliabilityTier,
    reliabilityLabelAr: reliability.reliabilityLabelAr,
    reliabilityLabelEn: reliability.reliabilityLabelEn,
    gradeAr: unified.gradeAr,
    gradeEn: unified.gradeEn,
    riskLevel: unified.riskLevel,
    riskLevelAr: unified.riskLevelAr,
    riskLevelEn: unified.riskLevelEn,
    bias,
    biasLabelAr,
    biasLabelEn,
    verdictTitleAr,
    verdictTitleEn,
    verdictSummaryAr,
    verdictSummaryEn,
    focusIndicators: focusInd,
    structure,
    fibonacci,
    volumeProfile,
    divergence,
    entryPlans,
    ignition,
    scalpingExplosion,
    earlyDetection,
    explosion,
    preBreakout,
    momentum,
    scalping,
    breakout,
    mtf,
    pumpCandidate,
    investmentOutlook,
    referenceLevels: unified.referenceLevels,
    strengthsAr,
    strengthsEn,
    risksAr,
    risksEn,
  };
}
