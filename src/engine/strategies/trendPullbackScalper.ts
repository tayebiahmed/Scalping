import type {
  BtcRegimeSnapshot,
  Candle,
  UnifiedScanResult,
} from '../types.ts';
import { calculateAtrSeries, calcIndicators, emaSeries, rsiSeries } from '../indicators.ts';
import { buildProfitLadderPlan, computeProfitLadderStopUpdate } from '../profitLadder.ts';
import {
  evaluateAntiChopGuard,
  evaluateOrderFlowTrapGuard,
  evaluatePreExecutionLiquidity,
  evaluateTargetProfitFeasibility,
} from '../scalpingAuto.ts';
import { isLeveragedTokenSymbol } from '../strategyConsistency.ts';
import { DEFAULT_EXCLUDED_ASSETS } from '../defaultSettings.ts';

const EXCLUDED_BASE_ASSETS = new Set([
  ...DEFAULT_EXCLUDED_ASSETS.map((a) => a.toUpperCase()),
  'U',
  'USD1',
  'USDE',
  'RLUSD',
  'BFUSD',
  'XAUT',
]);

export interface TrendPullbackContext {
  symbol: string;
  targetPct?: 1 | 2 | number;
  feePct?: number;
  slippagePct?: number;
  ladderEnabled?: boolean;
  btcRegime?: BtcRegimeSnapshot | null;
  candles1hForBtc?: Candle[];
  candles15m?: Candle[];
  recentLossWithin30Min?: boolean;
  askWallBlockingTarget?: boolean;
  scanResult?: UnifiedScanResult | null;
  orderBookDepth?: { bids: Array<[number, number]>; asks: Array<[number, number]> } | null;
  orderUsd?: number;
  spreadPct?: number | null;
}

export interface TrendPullbackResult {
  ok: boolean;
  decision: 'ENTER' | 'REJECT';
  reasonAr: string;
  reasonEn: string;
  entryPrice: number;
  stopLoss: number;
  targetPrice: number;
  halfTargetPrice: number;
  tp2: number;
  tp3: number;
  riskRewardRatio: number;
  atr5m: number;
  swingLow: number;
  slDistancePct: number;
  timeStopMinutes: number;
  score: number;
  details: {
    trend15mOk: boolean;
    btcGuardOk: boolean;
    pullback5mOk: boolean;
    confirmation5mOk: boolean;
    vetoOk: boolean;
    rrOk: boolean;
    spreadOk: boolean;
  };
}

export interface TrendPullbackBacktestTrade {
  symbol: string;
  split: 'in_sample' | 'out_of_sample';
  entryTime: number;
  exitTime: number;
  entryPrice: number;
  exitPrice: number;
  stopLoss: number;
  targetPrice: number;
  barsHeld: number;
  exitReason: 'tp' | 'sl' | 'time_stop' | 'end_of_data';
  netReturnPct: number;
}

export interface TrendPullbackSplitStats {
  totalTrades: number;
  winsCount: number;
  lossesCount: number;
  winRatePct: number;
  avgWinPct: number;
  avgLossPct: number;
  netProfitPct: number;
  profitFactor: number;
  maxDrawdownPct: number;
  expectancyPct: number;
}

export interface TrendPullbackBacktestResult {
  symbol: string;
  totalTrades: number;
  winRatePct: number;
  avgWinPct: number;
  avgLossPct: number;
  netProfitPct: number;
  profitFactor: number;
  maxDrawdownPct: number;
  expectancyPct: number;
  inSampleWinRatePct: number;
  outOfSampleWinRatePct: number;
  inSampleStats: TrendPullbackSplitStats;
  outOfSampleStats: TrendPullbackSplitStats;
  trades: TrendPullbackBacktestTrade[];
  splitEmbargoBars: number;
  passedActivation: boolean;
  failureReasonsAr: string[];
  failureReasonsEn: string[];
}

export interface TrendPullbackPortfolioBacktestReport {
  generatedAt: string;
  targetPct: number;
  feePctPerSide: number;
  slippagePctPerSide: number;
  ladderEnabled: boolean;
  timeStopMinutes: number;
  symbolsTested: string[];
  totalBarsPerSymbolAvg: number;
  splitEmbargoBars: number;
  portfolioAccounting: {
    method: 'equal_weight_per_symbol';
    symbolAllocationPct: number;
    drawdownBasis: 'realized_trade_closes_only';
    markToMarketIncluded: false;
  };
  inSample: TrendPullbackSplitStats;
  outOfSample: TrendPullbackSplitStats;
  symbolDistribution: Array<{
    symbol: string;
    totalTrades: number;
    oosTrades: number;
    oosWinRatePct: number;
    oosNetProfitPct: number;
    oosProfitFactor: number;
  }>;
  passedActivation: boolean;
  activationCriteria: {
    minOosTrades: number;
    minOosProfitFactor: number;
    minOosExpectancyPct: number;
    maxOosDrawdownPct: number;
  };
  failureReasonsAr: string[];
  failureReasonsEn: string[];
}

/**
 * Selects top 25 liquid USDT Spot pairs with spread < 0.05%,
 * excluding stablecoins/fiat/commodity bases and leveraged tokens.
 */
export function selectTopLiquidPairsForTrendPullback<
  T extends {
    symbol: string;
    baseAsset?: string;
    quoteVolume: number;
    ignition?: { spreadPct?: number | null };
    spreadPct?: number | null;
  },
>(items: T[], openSymbols?: Set<string>, limit = 25): T[] {
  return [...items]
    .filter((item) => {
      const sym = (item.symbol || '').trim().toUpperCase();
      if (!sym.endsWith('USDT')) return false;
      if (openSymbols && openSymbols.has(sym)) return false;
      if (isLeveragedTokenSymbol(sym)) return false;
      const base = (item.baseAsset || sym.replace(/USDT$/, '')).toUpperCase();
      if (EXCLUDED_BASE_ASSETS.has(base)) return false;
      const spread = item.spreadPct ?? item.ignition?.spreadPct ?? null;
      if (spread !== null && spread !== undefined && spread >= 0.05) return false;
      return Number.isFinite(item.quoteVolume) && item.quoteVolume > 0;
    })
    .sort((a, b) => b.quoteVolume - a.quoteVolume)
    .slice(0, limit);
}

/**
 * Resamples closed 5m candles into closed 15m candles without look-ahead.
 * Each 15m bucket aligns to UTC 15-minute boundaries (900,000 ms).
 */
export function resampleClosed5mTo15m(candles5m: Candle[]): Candle[] {
  if (!candles5m || candles5m.length === 0) return [];
  const buckets = new Map<number, Candle[]>();
  const TF15_MS = 15 * 60_000;

  for (const c of candles5m) {
    const bucketOpen = Math.floor(c.openTime / TF15_MS) * TF15_MS;
    const arr = buckets.get(bucketOpen);
    if (arr) arr.push(c);
    else buckets.set(bucketOpen, [c]);
  }

  const out: Candle[] = [];
  const sortedKeys = Array.from(buckets.keys()).sort((a, b) => a - b);
  for (const bucketOpen of sortedKeys) {
    const group = [...buckets.get(bucketOpen)!].sort((a, b) => a.openTime - b.openTime);
    // A complete 15m bucket must contain exactly the three distinct, contiguous,
    // correctly aligned closed 5m bars. A count-only check can accept duplicates
    // or a missing interval and fabricate an invalid aggregate candle.
    const expectedOpenTimes = [bucketOpen, bucketOpen + 5 * 60_000, bucketOpen + 10 * 60_000];
    const completeBucket =
      group.length === 3 &&
      group.every((c, index) =>
        c.openTime === expectedOpenTimes[index] &&
        c.closeTime === expectedOpenTimes[index] + 5 * 60_000 - 1
      );
    if (!completeBucket) continue;
    const first = group[0];
    const last = group[2];
    out.push({
      openTime: bucketOpen,
      closeTime: bucketOpen + TF15_MS - 1,
      o: first.o,
      h: Math.max(...group.map((g) => g.h)),
      l: Math.min(...group.map((g) => g.l)),
      c: last.c,
      v: group.reduce((s, g) => s + g.v, 0),
      quoteVol: group.reduce((s, g) => s + (g.quoteVol ?? g.v * g.c), 0),
      takerBuyVol: group.every((g) => g.takerBuyVol !== undefined)
        ? group.reduce((s, g) => s + (g.takerBuyVol ?? 0), 0)
        : undefined,
      tradesCount: group.every((g) => g.tradesCount !== undefined)
        ? group.reduce((s, g) => s + (g.tradesCount ?? 0), 0)
        : undefined,
    });
  }
  return out;
}

function rejectResult(params: {
  reasonAr: string;
  reasonEn: string;
  entryPrice?: number;
  stopLoss?: number;
  targetPrice?: number;
  halfTargetPrice?: number;
  tp2?: number;
  tp3?: number;
  riskRewardRatio?: number;
  atr5m?: number;
  swingLow?: number;
  slDistancePct?: number;
  score?: number;
  details: TrendPullbackResult['details'];
}): TrendPullbackResult {
  return {
    ok: false,
    decision: 'REJECT',
    reasonAr: params.reasonAr,
    reasonEn: params.reasonEn,
    entryPrice: params.entryPrice ?? 0,
    stopLoss: params.stopLoss ?? 0,
    targetPrice: params.targetPrice ?? 0,
    halfTargetPrice: params.halfTargetPrice ?? 0,
    tp2: params.tp2 ?? 0,
    tp3: params.tp3 ?? 0,
    riskRewardRatio: Number((params.riskRewardRatio ?? 0).toFixed(2)),
    atr5m: params.atr5m ?? 0,
    swingLow: params.swingLow ?? 0,
    slDistancePct: Number((params.slDistancePct ?? 0).toFixed(3)),
    timeStopMinutes: 45,
    score: params.score ?? 0,
    details: params.details,
  };
}

/**
 * Pure closed-candle evaluation for Trend Pullback Scalper.
 * Supports either `(candles5m, candles15m, context)` or `(candles5m, contextWith15m)`.
 */
export function evaluateTrendPullback(
  candles5m: Candle[],
  candles15mOrContext: Candle[] | TrendPullbackContext,
  maybeContext?: TrendPullbackContext
): TrendPullbackResult {
  const context: TrendPullbackContext = Array.isArray(candles15mOrContext)
    ? maybeContext ?? { symbol: 'UNKNOWN' }
    : candles15mOrContext;
  const candles15m = Array.isArray(candles15mOrContext)
    ? candles15mOrContext
    : context.candles15m ?? [];

  const targetPct = context.targetPct === 2 ? 2 : 1;
  const feePct = Number.isFinite(context.feePct) ? Math.max(0, Number(context.feePct)) : 0.1;
  const feeRate = feePct / 100;
  const slippagePct = Number.isFinite(context.slippagePct)
    ? Math.max(0, Number(context.slippagePct))
    : 0;
  const slippageRate = slippagePct / 100;
  const ladderEnabled = context.ladderEnabled !== false;

  if (!candles5m || candles5m.length < 30 || !candles15m || candles15m.length < 200) {
    return rejectResult({
      reasonAr: 'بيانات الشموع غير كافية (يتطلب 200 شمعة 15m لحساب EMA200 و30 شمعة 5m)',
      reasonEn: 'Insufficient closed candle data (requires >= 200 15m bars for EMA200 and >= 30 5m bars)',
      details: {
        trend15mOk: false,
        btcGuardOk: false,
        pullback5mOk: false,
        confirmation5mOk: false,
        vetoOk: false,
        rrOk: false,
        spreadOk: true,
      },
    });
  }

  // Spread filter (< 0.05%) if live/snapshot spread provided
  const spread = context.spreadPct ?? context.scanResult?.ignition?.spreadPct ?? null;
  if (spread !== null && spread !== undefined && spread >= 0.05) {
    return rejectResult({
      reasonAr: `السبريد (${spread.toFixed(3)}%) يتجاوز الحد الأقصى المسموح (0.05%)`,
      reasonEn: `Bid/ask spread (${spread.toFixed(3)}%) exceeds max 0.05% limit`,
      entryPrice: candles5m[candles5m.length - 1].c,
      details: {
        trend15mOk: false,
        btcGuardOk: true,
        pullback5mOk: false,
        confirmation5mOk: false,
        vetoOk: false,
        rrOk: false,
        spreadOk: false,
      },
    });
  }

  // 1) Trend Filter (15m): EMA50 > EMA200, EMA50 slope > 0, and Price > VWAP
  const closes15m = candles15m.map((c) => c.c);
  const ema50Series15m = emaSeries(closes15m, 50);
  const ema200Series15m = emaSeries(closes15m, 200);
  const ind15m = calcIndicators(candles15m);

  const ema50Now = ema50Series15m[ema50Series15m.length - 1];
  const ema50Prev = ema50Series15m[ema50Series15m.length - 2];
  const ema200Now = ema200Series15m[ema200Series15m.length - 1];
  const lastClose15m = candles15m[candles15m.length - 1].c;
  const vwap15m = ind15m.vwap;
  const ema50SlopePositive =
    Number.isFinite(ema50Now) && Number.isFinite(ema50Prev) && ema50Now > ema50Prev;

  const trend15mOk =
    Number.isFinite(ema50Now) &&
    Number.isFinite(ema200Now) &&
    ema50Now > ema200Now &&
    ema50SlopePositive &&
    Number.isFinite(vwap15m) &&
    lastClose15m > vwap15m;

  const confirmBar = candles5m[candles5m.length - 1];
  const prevBar = candles5m[candles5m.length - 2];
  const lastClose = confirmBar.c;

  if (!trend15mOk) {
    return rejectResult({
      reasonAr:
        'فشل فلتر الاتجاه على 15m (EMA50 > EMA200 وميل EMA50 موجب والسعر أعلى VWAP)',
      reasonEn:
        '15m trend filter failed (requires EMA50 > EMA200, positive EMA50 slope, and close > VWAP)',
      entryPrice: lastClose,
      details: {
        trend15mOk: false,
        btcGuardOk: true,
        pullback5mOk: false,
        confirmation5mOk: false,
        vetoOk: true,
        rrOk: false,
        spreadOk: true,
      },
    });
  }

  // 2) BTC Market Guard: regime not negative & no sharp 1h drop
  let btcGuardOk = true;
  if (
    context.btcRegime &&
    (context.btcRegime.regime === 'risk_off' ||
      context.btcRegime.blockNewAltcoinAlerts ||
      context.btcRegime.change1hPct <= -1.5)
  ) {
    btcGuardOk = false;
  }
  if (context.candles1hForBtc && context.candles1hForBtc.length >= 2) {
    const btcLatest = context.candles1hForBtc[context.candles1hForBtc.length - 1].c;
    const btcPrev = context.candles1hForBtc[context.candles1hForBtc.length - 2].c;
    if (btcPrev > 0 && (btcLatest - btcPrev) / btcPrev <= -0.015) {
      btcGuardOk = false;
    }
  }

  if (!btcGuardOk) {
    return rejectResult({
      reasonAr: 'حارس البيتكوين رفض الدخول بسبب سلبية السوق أو هبوط حاد خلال آخر ساعة',
      reasonEn: 'BTC market guard rejected entry (negative regime or sharp 1h drop)',
      entryPrice: lastClose,
      details: {
        trend15mOk: true,
        btcGuardOk: false,
        pullback5mOk: false,
        confirmation5mOk: false,
        vetoOk: true,
        rrOk: false,
        spreadOk: true,
      },
    });
  }

  // Compute 5m indicators across closed bars
  const closes5m = candles5m.map((c) => c.c);
  const ema21Series5m = emaSeries(closes5m, 21);
  const rsiSeries5m = rsiSeries(closes5m, 14);
  const atrSeries5m = calculateAtrSeries(candles5m, 14);
  const n = candles5m.length;

  // Baseline 20-candle average volume excluding the confirmation bar itself
  const volWindowForConfirm = candles5m.slice(Math.max(0, n - 21), n - 1);
  const avgVolume20Confirm =
    volWindowForConfirm.reduce((s, c) => s + c.v, 0) /
    Math.max(1, volWindowForConfirm.length);

  // 3) Pullback (5m): Check immediately preceding closed pullback bar(s) [n-2] or [n-3]
  //    - Touched EMA21 ± 0.15%
  //    - RSI(14) between 38 and 52
  //    - Contracting volume (< 20-candle average)
  const pullbackIndices = [n - 2, n - 3].filter((idx) => idx >= 20);
  let pullback5mOk = false;
  let pullbackDetail = { touched: false, rsiOk: false, volOk: false, rsiVal: 50 };

  for (const idx of pullbackIndices) {
    const bar = candles5m[idx];
    const ema21AtBar = ema21Series5m[idx];
    const rsiAtBar = rsiSeries5m[idx];
    const volLookback = candles5m.slice(Math.max(0, idx - 20), idx);
    const avgVolAtBar =
      volLookback.length > 0
        ? volLookback.reduce((s, c) => s + c.v, 0) / volLookback.length
        : avgVolume20Confirm;

    if (!Number.isFinite(ema21AtBar) || ema21AtBar <= 0 || !Number.isFinite(rsiAtBar)) {
      continue;
    }

    const emaBandLow = ema21AtBar * (1 - 0.0015);
    const emaBandHigh = ema21AtBar * (1 + 0.0015);
    const touched =
      (bar.l <= emaBandHigh && bar.h >= emaBandLow) ||
      Math.abs(bar.c - ema21AtBar) / ema21AtBar <= 0.0015;
    const rsiOk = rsiAtBar >= 38 && rsiAtBar <= 52;
    const volOk = bar.v < avgVolAtBar;

    if (idx === n - 2) {
      pullbackDetail = { touched, rsiOk, volOk, rsiVal: rsiAtBar };
    }
    if (touched && rsiOk && volOk) {
      pullback5mOk = true;
      pullbackDetail = { touched, rsiOk, volOk, rsiVal: rsiAtBar };
      break;
    }
  }

  if (!pullback5mOk) {
    return rejectResult({
      reasonAr: `شروط التراجع على 5m غير مستوفاة (لمس EMA21±0.15%: ${pullbackDetail.touched}, RSI 38-52: ${pullbackDetail.rsiVal.toFixed(1)}, تقلص الحجم: ${pullbackDetail.volOk})`,
      reasonEn: `5m pullback condition unmet (EMA21±0.15%: ${pullbackDetail.touched}, RSI 38-52: ${pullbackDetail.rsiVal.toFixed(1)}, contracting vol: ${pullbackDetail.volOk})`,
      entryPrice: lastClose,
      score: 35,
      details: {
        trend15mOk: true,
        btcGuardOk: true,
        pullback5mOk: false,
        confirmation5mOk: false,
        vetoOk: true,
        rrOk: false,
        spreadOk: true,
      },
    });
  }

  // 4) Confirmation (5m): Latest closed candle closes above previous high with volume >= 1.4x 20-bar avg and no long upper wick
  const candleRange = confirmBar.h - confirmBar.l;
  const upperWick = confirmBar.h - Math.max(confirmBar.c, confirmBar.o);
  const upperWickRatio = candleRange > 0 ? upperWick / candleRange : 0;

  const closedAbovePrevHigh = confirmBar.c > prevBar.h && confirmBar.c > confirmBar.o;
  const volumeSurgeConfirmation =
    avgVolume20Confirm > 0 && confirmBar.v >= avgVolume20Confirm * 1.4;
  const shortUpperWick = upperWickRatio < 0.35;
  const confirmation5mOk =
    closedAbovePrevHigh && volumeSurgeConfirmation && shortUpperWick;

  if (!confirmation5mOk) {
    return rejectResult({
      reasonAr: `تأكيد شمعة 5m غير مكتمل (إغلاق فوق قمة السابقة: ${closedAbovePrevHigh}, حجم ≥ 1.4x: ${volumeSurgeConfirmation}, ذيل علوي قصير: ${shortUpperWick})`,
      reasonEn: `5m confirmation candle incomplete (close > prevHigh: ${closedAbovePrevHigh}, vol >= 1.4x: ${volumeSurgeConfirmation}, short upper wick: ${shortUpperWick})`,
      entryPrice: lastClose,
      score: 58,
      details: {
        trend15mOk: true,
        btcGuardOk: true,
        pullback5mOk: true,
        confirmation5mOk: false,
        vetoOk: true,
        rrOk: false,
        spreadOk: true,
      },
    });
  }

  // 5) Exits, Stop-Loss, and Net Risk/Reward
  const atr5m = atrSeries5m[n - 1];
  const recentForSwing = candles5m.slice(Math.max(0, n - 10), n - 1);
  const swingLow = recentForSwing.length
    ? Math.min(...recentForSwing.map((c) => c.l))
    : prevBar.l;

  const maxAllowedSlPct = targetPct === 1 ? 0.007 : 0.01;
  const minAllowedSlDist = Number.isFinite(atr5m) && atr5m > 0 ? 1.2 * atr5m : lastClose * 0.002;
  const minSlPct = minAllowedSlDist / lastClose;

  if (minSlPct > maxAllowedSlPct) {
    return rejectResult({
      reasonAr: `تذبذب 5m المرتفع (1.2×ATR = ${(minSlPct * 100).toFixed(2)}%) يتجاوز الحد الأقصى لوقف الخسارة (${(maxAllowedSlPct * 100).toFixed(1)}%)`,
      reasonEn: `5m ATR volatility (1.2x ATR = ${(minSlPct * 100).toFixed(2)}%) exceeds max SL cap (${(maxAllowedSlPct * 100).toFixed(1)}%)`,
      entryPrice: lastClose,
      atr5m: Number.isFinite(atr5m) ? atr5m : 0,
      swingLow,
      score: 65,
      details: {
        trend15mOk: true,
        btcGuardOk: true,
        pullback5mOk: true,
        confirmation5mOk: true,
        vetoOk: true,
        rrOk: false,
        spreadOk: true,
      },
    });
  }

  // Anchor slightly below swing low (0.05%), enforce >= 1.2 * ATR, and cap at maxAllowedSlPct
  const rawSwingDist = Math.max(0, lastClose - swingLow * 0.9995);
  const boundedSlDist = Math.min(
    lastClose * maxAllowedSlPct,
    Math.max(rawSwingDist, minAllowedSlDist)
  );
  const stopLoss = Number((lastClose - boundedSlDist).toFixed(8));
  const slDistancePct = lastClose > 0 ? ((lastClose - stopLoss) / lastClose) * 100 : 0;

  const ladder = buildProfitLadderPlan({
    entryPrice: lastClose,
    targetPct,
    feePct,
    ladderEnabled,
  });
  const targetPrice = ladder.tp1;

  // Compute net Risk/Reward after both-side fees and per-side slippage.
  // Slippage is modeled adversely: buy entry higher, sell exit lower.
  const estimatedEntryFill = lastClose * (1 + slippageRate);
  const estimatedTargetFill = targetPrice * (1 - slippageRate);
  const estimatedStopFill = stopLoss * (1 - slippageRate);
  const netRewardPct =
    ((estimatedTargetFill * (1 - feeRate) - estimatedEntryFill * (1 + feeRate)) /
      estimatedEntryFill) * 100;
  const netRiskPct =
    ((estimatedEntryFill * (1 + feeRate) - estimatedStopFill * (1 - feeRate)) /
      estimatedEntryFill) * 100;
  const riskRewardRatio = netRiskPct > 0 ? netRewardPct / netRiskPct : 0;
  const rrOk = riskRewardRatio >= 1.2;

  // 6) Veto Guards
  const vetoReasonsAr: string[] = [];
  const vetoReasonsEn: string[] = [];

  if (context.recentLossWithin30Min) {
    vetoReasonsAr.push('العملة خسرت خلال آخر 30 دقيقة');
    vetoReasonsEn.push('Symbol suffered a loss within the last 30 minutes');
  }
  if (context.askWallBlockingTarget) {
    vetoReasonsAr.push('جدار بيع قريب يمنع الوصول إلى الهدف');
    vetoReasonsEn.push('Nearby ask wall blocks profit target');
  }

  if (context.orderBookDepth) {
    const liq = evaluatePreExecutionLiquidity({
      bids: context.orderBookDepth.bids,
      asks: context.orderBookDepth.asks,
      orderUsd: context.orderUsd ?? 100,
      targetProfitPct: ((targetPrice - lastClose) / lastClose) * 100,
    });
    if (!liq.ok || (liq.askWallPrice && liq.askWallPrice <= targetPrice)) {
      vetoReasonsAr.push(liq.reasonAr || 'جدار بيع في دفتر الأوامر يمنع بلوغ الهدف');
      vetoReasonsEn.push(liq.reasonEn || 'Orderbook ask wall blocks target');
    }
  }

  if (context.scanResult) {
    const chop = evaluateAntiChopGuard(context.scanResult);
    if (!chop.ok) {
      vetoReasonsAr.push(chop.reasonAr || 'فشل فلتر منع التذبذب الجانبي (Anti-Chop)');
      vetoReasonsEn.push(chop.reasonEn || 'Anti-chop guard rejected entry');
    }
    const trap = evaluateOrderFlowTrapGuard(context.scanResult);
    if (!trap.ok) {
      vetoReasonsAr.push(trap.reasonAr || 'فشل فلتر تدفق الأوامر (OrderFlowTrap)');
      vetoReasonsEn.push(trap.reasonEn || 'Order-flow trap guard rejected entry');
    }
    const feas = evaluateTargetProfitFeasibility(context.scanResult, targetPct, feePct);
    if (!feas.feasible) {
      vetoReasonsAr.push(feas.reasonAr || 'الهدف غير قابل للتحقق فنياً');
      vetoReasonsEn.push(feas.reasonEn || 'Target profit feasibility check failed');
    }
  } else {
    // Candle-derived fallback veto when running pure OHLCV backtest / unit evaluation
    const ind5m = calcIndicators(candles5m);
    if (ind5m.atrPct > 0 && ind5m.atrPct < 0.08) {
      vetoReasonsAr.push('سوق خامد لا يكفي لتحقيق الهدف');
      vetoReasonsEn.push('Market volatility too flat for target');
    }
    if (confirmBar.takerBuyVol !== undefined && confirmBar.v > 0) {
      const takerPct = (confirmBar.takerBuyVol / confirmBar.v) * 100;
      if (takerPct < 45) {
        vetoReasonsAr.push(`ضعف سيولة المشتري المباشر (${takerPct.toFixed(0)}%)`);
        vetoReasonsEn.push(`Weak confirmation taker buy flow (${takerPct.toFixed(0)}%)`);
      }
    }
  }

  const vetoOk = vetoReasonsAr.length === 0;

  if (!vetoOk || !rrOk) {
    const reasonAr = !vetoOk
      ? `تم رفض الصفقة بواسطة الفيتو: ${vetoReasonsAr[0]}`
      : `نسبة العائد للمخاطرة بعد الرسوم (${riskRewardRatio.toFixed(2)}) أقل من الحد الأدنى 1.2`;
    const reasonEn = !vetoOk
      ? `Veto triggered: ${vetoReasonsEn[0]}`
      : `Net risk/reward (${riskRewardRatio.toFixed(2)}) below 1.2 minimum`;
    return rejectResult({
      reasonAr,
      reasonEn,
      entryPrice: lastClose,
      stopLoss,
      targetPrice,
      halfTargetPrice: ladder.halfTargetPrice,
      tp2: ladder.tp2,
      tp3: ladder.tp3,
      riskRewardRatio,
      atr5m: Number.isFinite(atr5m) ? atr5m : 0,
      swingLow,
      slDistancePct,
      score: 70,
      details: {
        trend15mOk: true,
        btcGuardOk: true,
        pullback5mOk: true,
        confirmation5mOk: true,
        vetoOk,
        rrOk,
        spreadOk: true,
      },
    });
  }

  return {
    ok: true,
    decision: 'ENTER',
    reasonAr: `دخول مؤكد على ${context.symbol}: اتجاه 15m صاعد فوق VWAP + تراجع لـ EMA21 على 5m + تأكيد حجم ≥1.4x (R:R ${riskRewardRatio.toFixed(2)})`,
    reasonEn: `Verified entry on ${context.symbol}: 15m uptrend > VWAP + 5m EMA21 pullback + >=1.4x volume break (R:R ${riskRewardRatio.toFixed(2)})`,
    entryPrice: Number(lastClose.toFixed(8)),
    stopLoss,
    targetPrice,
    halfTargetPrice: ladder.halfTargetPrice,
    tp2: ladder.tp2,
    tp3: ladder.tp3,
    riskRewardRatio: Number(riskRewardRatio.toFixed(2)),
    atr5m: Number((Number.isFinite(atr5m) ? atr5m : 0).toFixed(8)),
    swingLow: Number(swingLow.toFixed(8)),
    slDistancePct: Number(slDistancePct.toFixed(3)),
    timeStopMinutes: 45,
    score: 92,
    details: {
      trend15mOk: true,
      btcGuardOk: true,
      pullback5mOk: true,
      confirmation5mOk: true,
      vetoOk: true,
      rrOk: true,
      spreadOk: true,
    },
  };
}

export function summarizeTrendPullbackTrades(
  trades: TrendPullbackBacktestTrade[]
): TrendPullbackSplitStats {
  const totalTrades = trades.length;
  const wins = trades.filter((t) => t.netReturnPct > 0);
  const losses = trades.filter((t) => t.netReturnPct <= 0);
  const grossWin = wins.reduce((s, t) => s + t.netReturnPct, 0);
  const grossLoss = Math.abs(losses.reduce((s, t) => s + t.netReturnPct, 0));

  let equity = 100;
  let peak = 100;
  let maxDd = 0;
  for (const t of trades) {
    equity *= 1 + t.netReturnPct / 100;
    if (equity > peak) peak = equity;
    const dd = peak > 0 ? ((peak - equity) / peak) * 100 : 0;
    if (dd > maxDd) maxDd = dd;
  }

  const profitFactor =
    grossLoss > 0
      ? Number((grossWin / grossLoss).toFixed(2))
      : grossWin > 0
        ? Number(grossWin.toFixed(2))
        : 0;
  const expectancyPct =
    totalTrades > 0
      ? Number((trades.reduce((s, t) => s + t.netReturnPct, 0) / totalTrades).toFixed(3))
      : 0;

  return {
    totalTrades,
    winsCount: wins.length,
    lossesCount: losses.length,
    winRatePct: totalTrades > 0 ? Number(((wins.length / totalTrades) * 100).toFixed(2)) : 0,
    avgWinPct: wins.length > 0 ? Number((grossWin / wins.length).toFixed(3)) : 0,
    avgLossPct: losses.length > 0 ? Number((-grossLoss / losses.length).toFixed(3)) : 0,
    netProfitPct: Number((equity - 100).toFixed(2)),
    profitFactor,
    maxDrawdownPct: Number(maxDd.toFixed(2)),
    expectancyPct,
  };
}

/**
 * Portfolio summary with a fixed equal-weight sub-account per tested symbol.
 * Each symbol receives 1/N of starting capital and compounds only its own
 * sequential trades. Cross-symbol trades may overlap without pretending each
 * trade uses 100% of the portfolio. Drawdown is realized-at-exit only; no
 * intratrade mark-to-market series is available in the trade artifact.
 */
export function summarizeTrendPullbackPortfolioTrades(
  trades: TrendPullbackBacktestTrade[],
  symbols: string[]
): TrendPullbackSplitStats {
  const base = summarizeTrendPullbackTrades(trades);
  const uniqueSymbols = [...new Set(symbols)].sort();
  if (uniqueSymbols.length === 0) return base;

  const startingAllocation = 100 / uniqueSymbols.length;
  const equityBySymbol = new Map(uniqueSymbols.map((symbol) => [symbol, startingAllocation]));
  const ordered = [...trades]
    .filter((trade) => equityBySymbol.has(trade.symbol))
    .sort((a, b) => a.exitTime - b.exitTime || a.symbol.localeCompare(b.symbol));

  let peak = 100;
  let maxDrawdownPct = 0;
  let index = 0;
  while (index < ordered.length) {
    const exitTime = ordered[index].exitTime;
    // Apply every close at the same timestamp before measuring portfolio equity;
    // otherwise arbitrary symbol sort order creates artificial intra-timestamp DD.
    while (index < ordered.length && ordered[index].exitTime === exitTime) {
      const trade = ordered[index];
      const prior = equityBySymbol.get(trade.symbol) ?? 0;
      equityBySymbol.set(trade.symbol, prior * (1 + trade.netReturnPct / 100));
      index++;
    }
    const equity = [...equityBySymbol.values()].reduce((sum, value) => sum + value, 0);
    if (equity > peak) peak = equity;
    const drawdown = peak > 0 ? ((peak - equity) / peak) * 100 : 0;
    if (drawdown > maxDrawdownPct) maxDrawdownPct = drawdown;
  }

  const finalEquity = [...equityBySymbol.values()].reduce((sum, value) => sum + value, 0);
  return {
    ...base,
    netProfitPct: Number((finalEquity - 100).toFixed(2)),
    maxDrawdownPct: Number(maxDrawdownPct.toFixed(2)),
  };
}

/**
 * 70/30 chronological split over evaluable bars only. The first 600 bars
 * are indicator/15m-trend warmup and must not be counted as in-sample data.
 */
export function getTrendPullbackWalkForwardSplitIndex(candleCount: number): number {
  const firstEvaluationIndex = 600;
  const evaluationBarsCount = Math.max(0, candleCount - 2 - firstEvaluationIndex);
  return firstEvaluationIndex + Math.floor(evaluationBarsCount * 0.7);
}

/**
 * Zero-lookahead 70/30 walk-forward backtest on 5m closed candles.
 * - Resamples 5m history to 15m strictly up to current closed bar (no future leakage).
 * - Simulates 0.1% fee per side + 0.05% slippage, mandatory SL, profit ladder,
 *   30-minute post-loss cooldown, and 45-minute (9-bar) time-stop if < half target.
 */
export function runTrendPullbackBacktest(
  symbol: string,
  candles5m: Candle[],
  options?: {
    targetPct?: 1 | 2;
    feePct?: number;
    slippagePct?: number;
    ladderEnabled?: boolean;
    btcCandles1h?: Candle[];
    minOosTrades?: number;
  }
): TrendPullbackBacktestResult {
  const targetPct = options?.targetPct === 2 ? 2 : 1;
  const feePct = options?.feePct ?? 0.1;
  const slippagePct = options?.slippagePct ?? 0.05;
  const ladderEnabled = options?.ladderEnabled !== false;
  const feeRate = feePct / 100;
  const slipRate = slippagePct / 100;
  const minOosTrades = options?.minOosTrades ?? 100;

  const emptyStats = summarizeTrendPullbackTrades([]);
  // Need >= 600 5m bars for 200 closed 15m EMA200 warmup + walk-forward test window
  if (!candles5m || candles5m.length < 630) {
    return {
      symbol,
      totalTrades: 0,
      winRatePct: 0,
      avgWinPct: 0,
      avgLossPct: 0,
      netProfitPct: 0,
      profitFactor: 0,
      maxDrawdownPct: 0,
      expectancyPct: 0,
      inSampleWinRatePct: 0,
      outOfSampleWinRatePct: 0,
      inSampleStats: emptyStats,
      outOfSampleStats: emptyStats,
      trades: [],
      splitEmbargoBars: 0,
      passedActivation: false,
      failureReasonsAr: ['بيانات الشموع لا تكفي لحساب EMA200 على 15m وتقسيم 70/30'],
      failureReasonsEn: ['Insufficient 5m bars for 15m EMA200 warmup and 70/30 split'],
    };
  }

  const candles15mAll = resampleClosed5mTo15m(candles5m);
  const firstEvaluationIndex = 600;
  const maxHorizonBars = 60;
  // Split only the evaluable region; the 600-bar warmup must not count as IS.
  const splitIdx = getTrendPullbackWalkForwardSplitIndex(candles5m.length);
  const trades: TrendPullbackBacktestTrade[] = [];
  let splitEmbargoBars = 0;

  // Map 15m and BTC 1h closed bars incrementally so bar i ONLY sees completed bars with closeTime <= candles5m[i].closeTime
  let ptr15 = 0;
  const seen15m: Candle[] = [];
  let ptrBtc = 0;
  const btcBarsSorted = options?.btcCandles1h ?? [];
  let lastLossCloseTime = -Infinity;
  let i = firstEvaluationIndex;

  while (i < candles5m.length - 2) {
    // Purge the final maximum-holding-period window of IS signal bars so no
    // training trade can use price data from the OOS segment to determine its exit.
    if (i < splitIdx && i + maxHorizonBars >= splitIdx) {
      splitEmbargoBars++;
      i++;
      continue;
    }
    const bar = candles5m[i];
    while (ptr15 < candles15mAll.length && candles15mAll[ptr15].closeTime <= bar.closeTime) {
      seen15m.push(candles15mAll[ptr15]);
      ptr15++;
    }
    while (ptrBtc < btcBarsSorted.length && btcBarsSorted[ptrBtc].closeTime <= bar.closeTime) {
      ptrBtc++;
    }

    if (seen15m.length < 200) {
      i++;
      continue;
    }

    // Exact O(1) pre-filter on confirmation candle [i] before constructing slices & calling evaluateTrendPullback
    const prevBar = candles5m[i - 1];
    if (bar.c <= prevBar.h || bar.c <= bar.o) {
      i++;
      continue;
    }
    const barRange = bar.h - bar.l;
    const upperWick = bar.h - Math.max(bar.c, bar.o);
    if (barRange > 0 && upperWick / barRange >= 0.35) {
      i++;
      continue;
    }
    let vol20Sum = 0;
    const volStart = Math.max(0, i - 20);
    for (let k = volStart; k < i; k++) vol20Sum += candles5m[k].v;
    const avgVol20 = vol20Sum / Math.max(1, i - volStart);
    if (avgVol20 <= 0 || bar.v < avgVol20 * 1.4) {
      i++;
      continue;
    }

    const recentLossWithin30Min = bar.closeTime - lastLossCloseTime <= 30 * 60_000;
    const window5m = candles5m.slice(Math.max(0, i - 80), i + 1);
    const window15m = seen15m.slice(-220);
    const btcWindow1h = ptrBtc >= 2 ? btcBarsSorted.slice(Math.max(0, ptrBtc - 24), ptrBtc) : undefined;

    const evalRes = evaluateTrendPullback(window5m, window15m, {
      symbol,
      targetPct,
      feePct,
      slippagePct,
      ladderEnabled,
      recentLossWithin30Min,
      candles1hForBtc: btcWindow1h,
    });

    if (!evalRes.ok) {
      i++;
      continue;
    }

    // Simulate fill at next 5m open with slippage (zero look-ahead)
    const entryIdx = i + 1;
    const entryCandle = candles5m[entryIdx];
    const execEntry = entryCandle.o * (1 + slipRate);
    if (execEntry <= 0) {
      i++;
      continue;
    }

    // Re-anchor SL/TP proportionally on actual next-bar fill price
    const slRatio = Math.max(0.002, (evalRes.entryPrice - evalRes.stopLoss) / evalRes.entryPrice);
    let activeSl = execEntry * (1 - slRatio);
    const ladder = buildProfitLadderPlan({
      entryPrice: execEntry,
      targetPct,
      feePct,
      ladderEnabled,
    });
    const halfTarget = ladder.halfTargetPrice;

    let remainingFrac = 1.0;
    let totalNetReturnPct = -feePct; // entry fee on full notional
    let reachedHalfTarget = false;
    let tp1Closed = false;
    let peakHigh = execEntry;
    let exitPrice = execEntry;
    let exitReason: TrendPullbackBacktestTrade['exitReason'] = 'end_of_data';
    let exitBarIdx = Math.min(candles5m.length - 1, entryIdx);

    // 45 minutes = 9 bars on 5m timeframe
    const TIME_STOP_BARS = 9;

    for (let j = entryIdx; j < Math.min(candles5m.length, entryIdx + maxHorizonBars); j++) {
      const c = candles5m[j];
      const barsElapsed = j - entryIdx + 1;
      exitBarIdx = j;

      if (c.h > peakHigh) peakHigh = c.h;
      if (peakHigh >= halfTarget) reachedHalfTarget = true;

      // 1. Check Stop-Loss first (conservative tie-breaker)
      if (c.l <= activeSl) {
        const slFill = (c.o <= activeSl ? c.o : activeSl) * (1 - slipRate);
        const grossPct = ((slFill - execEntry) / execEntry) * 100;
        totalNetReturnPct += remainingFrac * (grossPct - feePct);
        exitPrice = slFill;
        exitReason = 'sl';
        remainingFrac = 0;
        break;
      }

      // 2. Check Profit Ladder / Take-Profit
      if (ladderEnabled) {
        if (!tp1Closed && c.h >= ladder.tp1) {
          const tp1Fill = c.o >= ladder.tp1 ? c.o : ladder.tp1;
          const grossPct = ((tp1Fill - execEntry) / execEntry) * 100;
          const closeFrac = Math.min(remainingFrac, ladder.tp1CloseFraction);
          totalNetReturnPct += closeFrac * (grossPct - feePct);
          remainingFrac = Number((remainingFrac - closeFrac).toFixed(6));
          tp1Closed = true;
          exitPrice = tp1Fill;
          exitReason = 'tp';
          if (remainingFrac <= 0.0001) break;
        }
        if (tp1Closed && c.h >= ladder.tp2 && remainingFrac > 0) {
          const tp2Fill = c.o >= ladder.tp2 ? c.o : ladder.tp2;
          const grossPct = ((tp2Fill - execEntry) / execEntry) * 100;
          totalNetReturnPct += remainingFrac * (grossPct - feePct);
          remainingFrac = 0;
          exitPrice = tp2Fill;
          exitReason = 'tp';
          break;
        }
        activeSl = computeProfitLadderStopUpdate({
          entryPrice: execEntry,
          currentStopLoss: activeSl,
          tp1: ladder.tp1,
          highPrice: peakHigh,
          feePct,
          ladderEnabled: true,
        });
      } else if (c.h >= ladder.tp1) {
        const tpFill = c.o >= ladder.tp1 ? c.o : ladder.tp1;
        const grossPct = ((tpFill - execEntry) / execEntry) * 100;
        totalNetReturnPct += remainingFrac * (grossPct - feePct);
        remainingFrac = 0;
        exitPrice = tpFill;
        exitReason = 'tp';
        break;
      }

      // 3. 45-Minute Time-Stop: close if 45m elapsed without reaching half target
      if (barsElapsed >= TIME_STOP_BARS && !reachedHalfTarget) {
        const tsFill = c.c * (1 - slipRate);
        const grossPct = ((tsFill - execEntry) / execEntry) * 100;
        totalNetReturnPct += remainingFrac * (grossPct - feePct);
        remainingFrac = 0;
        exitPrice = tsFill;
        exitReason = 'time_stop';
        break;
      }
    }

    if (remainingFrac > 0.0001) {
      const endC = candles5m[exitBarIdx];
      const endFill = endC.c * (1 - slipRate);
      const grossPct = ((endFill - execEntry) / execEntry) * 100;
      totalNetReturnPct += remainingFrac * (grossPct - feePct);
      exitPrice = endFill;
    }

    const netReturnPct = Number(totalNetReturnPct.toFixed(4));
    const exitTime = candles5m[exitBarIdx].closeTime;
    if (netReturnPct <= 0) {
      lastLossCloseTime = exitTime;
    }

    trades.push({
      symbol,
      split: i < splitIdx ? 'in_sample' : 'out_of_sample',
      entryTime: entryCandle.openTime,
      exitTime,
      entryPrice: Number(execEntry.toFixed(8)),
      exitPrice: Number(exitPrice.toFixed(8)),
      stopLoss: Number(activeSl.toFixed(8)),
      targetPrice: ladder.tp1,
      barsHeld: exitBarIdx - entryIdx + 1,
      exitReason,
      netReturnPct,
    });

    // Advance pointer past exit bar (strict single open position)
    i = exitBarIdx + 1;
  }

  const inSampleTrades = trades.filter((t) => t.split === 'in_sample');
  const outOfSampleTrades = trades.filter((t) => t.split === 'out_of_sample');
  const inSampleStats = summarizeTrendPullbackTrades(inSampleTrades);
  const outOfSampleStats = summarizeTrendPullbackTrades(outOfSampleTrades);
  const overallStats = summarizeTrendPullbackTrades(trades);

  const failureReasonsAr: string[] = [];
  const failureReasonsEn: string[] = [];
  if (outOfSampleStats.totalTrades < minOosTrades) {
    failureReasonsAr.push(
      `عدد الصفقات خارج العينة (${outOfSampleStats.totalTrades}) أقل من الحد المطلوب (${minOosTrades})`
    );
    failureReasonsEn.push(
      `Out-of-sample trade count (${outOfSampleStats.totalTrades}) < required ${minOosTrades}`
    );
  }
  if (outOfSampleStats.profitFactor < 1.3) {
    failureReasonsAr.push(
      `معامل الربح خارج العينة (${outOfSampleStats.profitFactor}) أقل من الحد المطلوب (1.3)`
    );
    failureReasonsEn.push(
      `Out-of-sample Profit Factor (${outOfSampleStats.profitFactor}) < required 1.3`
    );
  }
  if (outOfSampleStats.expectancyPct <= 0) {
    failureReasonsAr.push(
      `التوقع الرياضي بعد الرسوم (${outOfSampleStats.expectancyPct}%) ليس موجباً`
    );
    failureReasonsEn.push(
      `Out-of-sample expectancy after fees (${outOfSampleStats.expectancyPct}%) is not positive`
    );
  }
  if (outOfSampleStats.maxDrawdownPct >= 10) {
    failureReasonsAr.push(
      `أقصى تراجع (${outOfSampleStats.maxDrawdownPct}%) يساوي أو يتجاوز 10%`
    );
    failureReasonsEn.push(
      `Out-of-sample max drawdown (${outOfSampleStats.maxDrawdownPct}%) >= 10%`
    );
  }

  return {
    symbol,
    totalTrades: overallStats.totalTrades,
    winRatePct: overallStats.winRatePct,
    avgWinPct: overallStats.avgWinPct,
    avgLossPct: overallStats.avgLossPct,
    netProfitPct: overallStats.netProfitPct,
    profitFactor: overallStats.profitFactor,
    maxDrawdownPct: overallStats.maxDrawdownPct,
    expectancyPct: overallStats.expectancyPct,
    inSampleWinRatePct: inSampleStats.winRatePct,
    outOfSampleWinRatePct: outOfSampleStats.winRatePct,
    inSampleStats,
    outOfSampleStats,
    trades,
    splitEmbargoBars,
    passedActivation: failureReasonsAr.length === 0,
    failureReasonsAr,
    failureReasonsEn,
  };
}

/**
 * Aggregates 70/30 walk-forward backtests across a portfolio of symbols (e.g. Top 25 liquid USDT pairs over 3 months).
 */
export function runTrendPullbackPortfolioBacktest(
  candlesBySymbol: Map<string, Candle[]>,
  options?: {
    targetPct?: 1 | 2;
    feePct?: number;
    slippagePct?: number;
    ladderEnabled?: boolean;
    btcCandles1h?: Candle[];
    minOosTrades?: number;
  }
): TrendPullbackPortfolioBacktestReport {
  const targetPct = options?.targetPct === 2 ? 2 : 1;
  const feePct = options?.feePct ?? 0.1;
  const slippagePct = options?.slippagePct ?? 0.05;
  const ladderEnabled = options?.ladderEnabled !== false;
  const minOosTrades = options?.minOosTrades ?? 100;

  const allTrades: TrendPullbackBacktestTrade[] = [];
  const symbolsTested: string[] = [];
  let totalBars = 0;
  let totalSplitEmbargoBars = 0;
  const distribution: TrendPullbackPortfolioBacktestReport['symbolDistribution'] = [];

  for (const [symbol, candles] of candlesBySymbol.entries()) {
    symbolsTested.push(symbol);
    totalBars += candles.length;
    const symRes = runTrendPullbackBacktest(symbol, candles, {
      targetPct,
      feePct,
      slippagePct,
      ladderEnabled,
      btcCandles1h: options?.btcCandles1h,
      minOosTrades,
    });
    allTrades.push(...symRes.trades);
    totalSplitEmbargoBars += symRes.splitEmbargoBars;
    distribution.push({
      symbol,
      totalTrades: symRes.totalTrades,
      oosTrades: symRes.outOfSampleStats.totalTrades,
      oosWinRatePct: symRes.outOfSampleStats.winRatePct,
      oosNetProfitPct: symRes.outOfSampleStats.netProfitPct,
      oosProfitFactor: symRes.outOfSampleStats.profitFactor,
    });
  }

  // Use one equal-weight capital sub-account per symbol. Cross-symbol trades
  // may overlap; they must not each compound as if they used 100% of capital.
  allTrades.sort((a, b) => a.exitTime - b.exitTime);
  const inSampleTrades = allTrades.filter((t) => t.split === 'in_sample');
  const oosTrades = allTrades.filter((t) => t.split === 'out_of_sample');

  const inSample = summarizeTrendPullbackPortfolioTrades(inSampleTrades, symbolsTested);
  const outOfSample = summarizeTrendPullbackPortfolioTrades(oosTrades, symbolsTested);
  const splitEmbargoBars = totalSplitEmbargoBars;

  const failureReasonsAr: string[] = [];
  const failureReasonsEn: string[] = [];
  if (outOfSample.totalTrades < minOosTrades) {
    failureReasonsAr.push(
      `عدد الصفقات على بيانات الاختبار الخارجي (${outOfSample.totalTrades}) أقل من الحد المطلوب (${minOosTrades})`
    );
    failureReasonsEn.push(
      `Out-of-sample trades (${outOfSample.totalTrades}) < required ${minOosTrades}`
    );
  }
  if (outOfSample.profitFactor < 1.3) {
    failureReasonsAr.push(
      `Profit Factor على الاختبار الخارجي (${outOfSample.profitFactor}) أقل من 1.3`
    );
    failureReasonsEn.push(
      `Out-of-sample Profit Factor (${outOfSample.profitFactor}) < 1.3`
    );
  }
  if (outOfSample.expectancyPct <= 0) {
    failureReasonsAr.push(
      `التوقع الرياضي الصافي بعد الرسوم والانزلاق (${outOfSample.expectancyPct}%) غير موجب`
    );
    failureReasonsEn.push(
      `Out-of-sample expectancy after fees & slippage (${outOfSample.expectancyPct}%) <= 0`
    );
  }
  if (outOfSample.maxDrawdownPct >= 10) {
    failureReasonsAr.push(
      `أقصى تراجع على الاختبار الخارجي (${outOfSample.maxDrawdownPct}%) >= 10%`
    );
    failureReasonsEn.push(
      `Out-of-sample max drawdown (${outOfSample.maxDrawdownPct}%) >= 10%`
    );
  }

  return {
    generatedAt: new Date().toISOString(),
    targetPct,
    feePctPerSide: feePct,
    slippagePctPerSide: slippagePct,
    ladderEnabled,
    timeStopMinutes: 45,
    symbolsTested,
    totalBarsPerSymbolAvg:
      symbolsTested.length > 0 ? Math.round(totalBars / symbolsTested.length) : 0,
    splitEmbargoBars,
    portfolioAccounting: {
      method: 'equal_weight_per_symbol',
      symbolAllocationPct: symbolsTested.length > 0 ? Number((100 / symbolsTested.length).toFixed(4)) : 0,
      drawdownBasis: 'realized_trade_closes_only',
      markToMarketIncluded: false,
    },
    inSample,
    outOfSample,
    symbolDistribution: distribution.sort((a, b) => b.oosTrades - a.oosTrades),
    passedActivation: failureReasonsAr.length === 0,
    activationCriteria: {
      minOosTrades,
      minOosProfitFactor: 1.3,
      minOosExpectancyPct: 0,
      maxOosDrawdownPct: 10,
    },
    failureReasonsAr,
    failureReasonsEn,
  };
}
