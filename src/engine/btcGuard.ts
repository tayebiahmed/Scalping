import { calcIndicators } from './indicators.ts';
import type {
  BinanceTicker24h,
  BtcRegimeSnapshot,
  BtcRegimeState,
  Candle,
  PreExplosionEngineResult,
} from './types.ts';

function inferCandleTrend(candles?: Candle[]): {
  trend: 'bullish' | 'bearish' | 'neutral';
  changePct: number;
} {
  if (!candles || candles.length < 10) {
    return { trend: 'neutral', changePct: 0 };
  }
  const ind = calcIndicators(candles);
  const last = candles[candles.length - 1];
  const prev = candles[candles.length - 2];
  const changePct = prev && prev.c > 0 ? Number((((last.c - prev.c) / prev.c) * 100).toFixed(2)) : 0;
  if (last.c >= ind.ema9 && ind.ema9 >= ind.ema21 && ind.rsi >= 48) {
    return { trend: 'bullish', changePct };
  }
  if (last.c < ind.ema9 && ind.ema9 < ind.ema21 && ind.rsi <= 50) {
    return { trend: 'bearish', changePct };
  }
  if (changePct <= -0.35 || ind.rsi <= 44) {
    return { trend: 'bearish', changePct };
  }
  if (changePct >= 0.35 && ind.rsi >= 55) {
    return { trend: 'bullish', changePct };
  }
  return { trend: 'neutral', changePct };
}

/**
 * Evaluates global market safety via BTCUSDT 1H structure, short-term 5m/15m/1h/4h drops,
 * EMA21/EMA50 trend bias, RSI, and ATR volatility.
 */
export function evaluateBtcRegimeGuard(
  btcCandles1h: Candle[],
  btcTicker?: BinanceTicker24h | null,
  nowMs = Date.now(),
  extraCandles?: { candles5m?: Candle[]; candles15m?: Candle[] }
): BtcRegimeSnapshot {
  const mtf5 = inferCandleTrend(extraCandles?.candles5m);
  const mtf15 = inferCandleTrend(extraCandles?.candles15m);

  if (btcCandles1h.length < 30) {
    const spot = btcTicker?.lastPrice ?? 0;
    const ch24 = btcTicker?.priceChangePercent ?? 0;
    const regime: BtcRegimeState =
      ch24 <= -4.0 ? 'risk_off' : ch24 <= -1.8 ? 'caution' : 'risk_on';
    const trend1h: 'bullish' | 'bearish' | 'neutral' =
      ch24 >= 0.8 ? 'bullish' : ch24 <= -0.8 ? 'bearish' : 'neutral';
    return {
      regime,
      labelAr:
        regime === 'risk_off'
          ? 'خطر هبوط البيتكوين'
          : regime === 'caution'
            ? 'حذر — تذبذب البيتكوين'
            : 'البيتكوين مستقر (آمن)',
      labelEn:
        regime === 'risk_off'
          ? 'BTC Risk-Off (Dump Guard)'
          : regime === 'caution'
            ? 'BTC Caution (Volatile)'
            : 'BTC Risk-On (Supportive)',
      reasonAr: 'اعتماداً على تغير 24 ساعة للبيتكوين',
      reasonEn: 'Evaluated from live 24h BTC ticker',
      btcPrice: spot,
      change1hPct: 0,
      change4hPct: 0,
      change24hPct: Number(ch24.toFixed(2)),
      atrPct: 0,
      rsi: 50,
      aboveEma21: ch24 >= 0,
      aboveEma50: ch24 >= 0,
      altcoinScoreAdjustment: regime === 'risk_off' ? -14 : regime === 'caution' ? -6 : 0,
      blockNewAltcoinAlerts: regime === 'risk_off',
      updatedAt: nowMs,
      change5mPct: mtf5.changePct,
      change15mPct: mtf15.changePct,
      trend5m: mtf5.trend,
      trend15m: mtf15.trend,
      trend1h,
    };
  }

  const ind = calcIndicators(btcCandles1h);
  const last = btcCandles1h[btcCandles1h.length - 1];
  const prev1 = btcCandles1h[btcCandles1h.length - 2];
  const prev4 = btcCandles1h[Math.max(0, btcCandles1h.length - 5)];

  const btcPrice = btcTicker?.lastPrice && btcTicker.lastPrice > 0 ? btcTicker.lastPrice : last.c;
  const change1hPct = prev1.c > 0 ? Number((((btcPrice - prev1.c) / prev1.c) * 100).toFixed(2)) : 0;
  const change4hPct = prev4.c > 0 ? Number((((btcPrice - prev4.c) / prev4.c) * 100).toFixed(2)) : 0;
  const change24hPct = btcTicker
    ? Number(btcTicker.priceChangePercent.toFixed(2))
    : Number(
        (
          btcCandles1h.length >= 25 && btcCandles1h[btcCandles1h.length - 25].c > 0
            ? ((btcPrice - btcCandles1h[btcCandles1h.length - 25].c) /
                btcCandles1h[btcCandles1h.length - 25].c) *
              100
            : change4hPct
        ).toFixed(2)
      );

  const aboveEma21 = btcPrice >= ind.ema21;
  const aboveEma50 = btcPrice >= ind.ema50;
  const trend1h: 'bullish' | 'bearish' | 'neutral' =
    aboveEma21 && aboveEma50 && ind.rsi >= 50
      ? 'bullish'
      : !aboveEma21 && !aboveEma50 && ind.rsi <= 46
        ? 'bearish'
        : 'neutral';

  let regime: BtcRegimeState = 'risk_on';
  let altcoinScoreAdjustment = 0;
  let blockNewAltcoinAlerts = false;
  let labelAr = 'البيتكوين مستقر وآمن للفرص';
  let labelEn = 'BTC Risk-On · Altcoins Supported';
  let reasonAr = 'البيتكوين أعلى EMA21 بدون ضغط بيعي مفاجئ.';
  let reasonEn = 'BTC holds above EMA21 with orderly volatility.';

  if (
    change1hPct <= -1.8 ||
    change4hPct <= -3.2 ||
    (!aboveEma21 && !aboveEma50 && ind.rsi <= 40 && change4hPct <= -1.2)
  ) {
    regime = 'risk_off';
    altcoinScoreAdjustment = -14;
    blockNewAltcoinAlerts = true;
    labelAr = 'خطر هبوط البيتكوين — حماية مفعّلة';
    labelEn = 'BTC Risk-Off · Dump Protection Active';
    reasonAr = `تراجع البيتكوين (${change1hPct}% ساعي / ${change4hPct}% خلال 4س) قد يسحب العملات البديلة للأسفل.`;
    reasonEn = `BTC sharp slide (${change1hPct}% 1h / ${change4hPct}% 4h) raises altcoin false-breakout risk.`;
  } else if (
    !aboveEma21 ||
    change1hPct <= -0.9 ||
    change4hPct <= -1.8 ||
    ind.atrPct >= 1.85 ||
    ind.rsi <= 45
  ) {
    regime = 'caution';
    altcoinScoreAdjustment = -6;
    labelAr = 'حذر — تذبذب في البيتكوين';
    labelEn = 'BTC Caution · Elevated Volatility';
    reasonAr = !aboveEma21
      ? 'البيتكوين يتداول دون EMA21 الساعي — اختر العملات ذات التجميع الأقوى فقط.'
      : `تذبذب ملحوظ على البيتكوين (ATR ${ind.atrPct.toFixed(2)}% / تغير 4س ${change4hPct}%).`;
    reasonEn = !aboveEma21
      ? 'BTC trading below 1H EMA21 — prioritize only strongest accumulation setups.'
      : `Elevated BTC volatility (ATR ${ind.atrPct.toFixed(2)}% / 4h ${change4hPct}%).`;
  }

  return {
    regime,
    labelAr,
    labelEn,
    reasonAr,
    reasonEn,
    btcPrice,
    change1hPct,
    change4hPct,
    change24hPct,
    atrPct: Number(ind.atrPct.toFixed(2)),
    rsi: Number(ind.rsi.toFixed(1)),
    aboveEma21,
    aboveEma50,
    altcoinScoreAdjustment,
    blockNewAltcoinAlerts,
    updatedAt: nowMs,
    change5mPct: mtf5.changePct,
    change15mPct: mtf15.changePct,
    trend5m: mtf5.trend,
    trend15m: mtf15.trend,
    trend1h,
  };
}

/**
 * Applies BTC Regime penalty to non-BTC altcoin Pre-Explosion evaluations when guard is enabled.
 */
export function applyBtcGuardToPreExplosion(
  symbol: string,
  preExplosion: PreExplosionEngineResult,
  btcGuard: BtcRegimeSnapshot | null | undefined,
  enabled = true
): PreExplosionEngineResult {
  if (!enabled || !btcGuard || symbol === 'BTCUSDT' || btcGuard.altcoinScoreAdjustment === 0) {
    return preExplosion;
  }

  const deduction = Math.abs(btcGuard.altcoinScoreAdjustment);
  const alreadyHas = preExplosion.penalties.some((p) => p.key === 'btc_regime_guard');
  if (alreadyHas) return preExplosion;

  const nextScore = Math.max(0, preExplosion.preExplosionScore - deduction);
  const nextPriority = Math.max(0, preExplosion.earlyOpportunityPriorityScore - deduction);

  return {
    ...preExplosion,
    preExplosionScore: nextScore,
    earlyOpportunityPriorityScore: nextPriority,
    penaltiesTotal: preExplosion.penaltiesTotal + deduction,
    penalties: [
      ...preExplosion.penalties,
      {
        key: 'btc_regime_guard',
        deduction,
        reasonAr: btcGuard.reasonAr,
        reasonEn: btcGuard.reasonEn,
      },
    ],
  };
}
