import type {
  AccumulationAnalysis,
  BreakoutLifecycleResult,
  BreakoutLifecycleStage,
  Candle,
  IndicatorSnapshot,
  LiquiditySweepAnalysis,
  MomentumDivergenceDetail,
  OrderFlowIntelligence,
  VolatilitySqueezeAnalysis,
} from './types.ts';

export interface LifecycleEvaluationInput {
  candles: Candle[];
  ind: IndicatorSnapshot;
  accumulation: AccumulationAnalysis;
  squeeze: VolatilitySqueezeAnalysis;
  orderFlow: OrderFlowIntelligence;
  liquiditySweep: LiquiditySweepAnalysis;
  divergence: MomentumDivergenceDetail;
}

const STAGE_META: Record<
  BreakoutLifecycleStage,
  { order: number; labelAr: string; labelEn: string }
> = {
  Accumulation: {
    order: 1,
    labelAr: 'مرحلة التجميع',
    labelEn: 'Accumulation',
  },
  Compression: {
    order: 2,
    labelAr: 'مرحلة ضغط التذبذب',
    labelEn: 'Compression',
  },
  'Building Momentum': {
    order: 3,
    labelAr: 'بداية تحوّل الزخم',
    labelEn: 'Building Momentum',
  },
  'Pre-Breakout': {
    order: 4,
    labelAr: 'اقتراب الاختراق',
    labelEn: 'Pre-Breakout',
  },
  'Breakout Confirmation': {
    order: 5,
    labelAr: 'تأكيد الاختراق',
    labelEn: 'Breakout Confirmation',
  },
  Retest: {
    order: 6,
    labelAr: 'إعادة الاختبار',
    labelEn: 'Retest',
  },
  Expansion: {
    order: 7,
    labelAr: 'الاندفاع السعري',
    labelEn: 'Expansion',
  },
  Exhaustion: {
    order: 8,
    labelAr: 'التشبع والإجهاد',
    labelEn: 'Exhaustion',
  },
  'Failed Breakout': {
    order: 9,
    labelAr: 'اختراق فاشل (كسر كاذب)',
    labelEn: 'Failed Breakout',
  },
};

export function getLifecycleStageMeta(stage: BreakoutLifecycleStage) {
  return STAGE_META[stage];
}

export function isPreBreakoutStage(stage: BreakoutLifecycleStage): boolean {
  return (
    stage === 'Accumulation' ||
    stage === 'Compression' ||
    stage === 'Building Momentum' ||
    stage === 'Pre-Breakout'
  );
}

/**
 * Classifies closed price action + order flow + volatility squeeze + structure
 * into one of 9 deterministic Breakout Lifecycle Stages.
 */
export function evaluateBreakoutLifecycle(
  input: LifecycleEvaluationInput
): BreakoutLifecycleResult {
  const {
    candles,
    ind,
    accumulation,
    squeeze,
    orderFlow,
    liquiditySweep,
    divergence,
  } = input;

  const lastClose = ind.lastClose > 0 ? ind.lastClose : 1;
  const prior = candles.slice(0, -1);
  const lookback20 = prior.slice(-20);
  const lookback40 = prior.slice(-40);

  // Structural resistance & invalidation
  const swingResistance20 = lookback20.length
    ? Math.max(...lookback20.map((c) => c.h))
    : ind.resistance || lastClose * 1.02;
  const swingResistance40 = lookback40.length
    ? Math.max(...lookback40.map((c) => c.h))
    : swingResistance20;

  // Choose nearest actionable resistance ceiling
  let nearestResistance = swingResistance20;
  if (lastClose > swingResistance20 * 1.003 && swingResistance40 > lastClose) {
    nearestResistance = swingResistance40;
  }

  const distanceToBreakoutPct = Number(
    (((nearestResistance - lastClose) / lastClose) * 100).toFixed(2)
  );

  const structuralSupport = Number.isFinite(ind.support) && ind.support > 0
    ? ind.support
    : lastClose * 0.96;
  const atrSafe = Math.max(ind.atr || lastClose * 0.01, lastClose * 0.004);
  const invalidationLevel = Number(
    Math.max(
      lastClose * 0.85,
      Math.min(structuralSupport * 0.996, lastClose - atrSafe * 1.15)
    ).toFixed(8)
  );

  const ema21DistPct =
    ind.ema21 > 0 ? ((lastClose - ind.ema21) / ind.ema21) * 100 : 0;

  // Check if a breakout occurred in the last 2..6 closed bars above an earlier ceiling (bars -26..-7)
  const earlierCeiling = candles.slice(-26, -6);
  const prevBoxHigh = earlierCeiling.length
    ? Math.max(...earlierCeiling.map((c) => c.h))
    : swingResistance20;
  const recent6 = candles.slice(-6);
  const brokePrevBoxRecently =
    recent6.length >= 3 &&
    recent6.slice(0, -1).some((c) => c.c > prevBoxHigh * 1.004);
  const holdingRetestBand =
    brokePrevBoxRecently &&
    lastClose >= prevBoxHigh * 0.992 &&
    lastClose <= prevBoxHigh * 1.022 &&
    ind.lastClose >= ind.lastOpen * 0.994;

  // Failed breakout detection: swept/closed above resistance in prev 1-3 bars, then slammed back inside/below
  const prevBar = candles[candles.length - 2];
  const recentBullTrapBar =
    prevBar &&
    prevBar.h > swingResistance20 * 1.002 &&
    lastClose < swingResistance20 * 0.996 &&
    lastClose < prevBar.c;

  let stage: BreakoutLifecycleStage = 'Accumulation';
  let confidence = 55;
  let transitionReasonAr = 'تجميع هادئ داخل النطاق قبل تشكل الانفجار';
  let transitionReasonEn = 'Quiet base accumulation inside trading range';

  // 1. Failed Breakout (Stage 9)
  if (
    liquiditySweep.falseBreakoutTrap ||
    recentBullTrapBar ||
    (brokePrevBoxRecently && lastClose < prevBoxHigh * 0.988 && orderFlow.takerBuyPct < 49)
  ) {
    stage = 'Failed Breakout';
    confidence = liquiditySweep.falseBreakoutTrap ? 84 : 74;
    transitionReasonAr =
      'كسر كاذب فوق المقاومة أعقبه إغلاق عائد داخل النطاق مع ضعف الطلب';
    transitionReasonEn =
      'Upside breakout rejected back below ceiling with fading buyer flow';
  }
  // 2. Exhaustion (Stage 8)
  else if (
    ind.rsi >= 76 ||
    ema21DistPct >= 8.0 ||
    (ema21DistPct >= 4.5 &&
      (divergence.bearishCount > 0 ||
        orderFlow.priceCvdDivergence === 'bearish_exhaustion' ||
        (ind.upperWickRatio >= 0.42 && ind.rsi >= 68)))
  ) {
    stage = 'Exhaustion';
    confidence = ind.rsi >= 78 || divergence.bearishCount > 0 ? 83 : 72;
    transitionReasonAr =
      'تمدد سعري مرتفع (تشبع شرائي أو ضعف تدفق بعد الاندفاع)';
    transitionReasonEn =
      'Overextended price stretch from EMA21 with exhaustion or fading volume signs';
  }
  // 3. Retest (Stage 6)
  else if (holdingRetestBand && ind.rsi <= 74 && orderFlow.takerBuyPct >= 48) {
    stage = 'Retest';
    confidence = orderFlow.takerBuyPct >= 53 ? 81 : 72;
    transitionReasonAr =
      'إعادة اختبار ناجحة لمستوى المقاومة المخترق وتحوله إلى دعم';
    transitionReasonEn =
      'Constructive retest holding former breakout ceiling as new support';
  }
  // 4. Breakout Confirmation (Stage 5)
  else if (
    lastClose > swingResistance20 * 1.002 &&
    ema21DistPct <= 4.8 &&
    (accumulation.volumeRatio20 >= 1.35 || orderFlow.takerBuyPct >= 54) &&
    ind.lastClose > ind.lastOpen
  ) {
    stage = 'Breakout Confirmation';
    confidence =
      accumulation.volumeRatio20 >= 1.6 && orderFlow.takerBuyPct >= 55 ? 88 : 78;
    transitionReasonAr =
      'إغلاق شمعة مؤكدة فوق سقف المقاومة بحجم تداول وتدفق شرائي داعم';
    transitionReasonEn =
      'Confirmed candle close above resistance supported by volume and taker buy flow';
  }
  // 5. Expansion (Stage 7)
  else if (
    (lastClose > swingResistance20 * 1.022 ||
      (brokePrevBoxRecently && ema21DistPct >= 2.8)) &&
    ind.ema9 > ind.ema21 &&
    ind.rsi < 76
  ) {
    stage = 'Expansion';
    confidence = 79;
    transitionReasonAr =
      'السعر في مرحلة توسّع واتجاه نشط فوق منطقة الاختراق';
    transitionReasonEn =
      'Active directional expansion underway above the broken base';
  }
  // 6. Pre-Breakout (Stage 4)
  else if (
    distanceToBreakoutPct >= -0.2 &&
    distanceToBreakoutPct <= 2.6 &&
    (squeeze.isSqueezeOn || squeeze.bbWidthPercentile <= 38 || accumulation.higherLowsCount >= 2) &&
    (orderFlow.orderFlowScore >= 56 ||
      accumulation.accumulationScore >= 58 ||
      ind.macd.improving)
  ) {
    stage = 'Pre-Breakout';
    confidence =
      squeeze.isSqueezeOn && orderFlow.takerBuyPct >= 53 ? 86 : 77;
    transitionReasonAr = `السعر يتمركز مباشرة أسفل المقاومة (${distanceToBreakoutPct.toFixed(2)}%) مع ضغط وتدفق شرائي إيجابي`;
    transitionReasonEn = `Coiling tightly below resistance (${distanceToBreakoutPct.toFixed(2)}%) with supportive buy flow`;
  }
  // 7. Building Momentum (Stage 3)
  else if (
    ((ind.macd.improving && ind.rsi >= 47 && ind.rsi <= 68) ||
      divergence.bullishCount > 0 ||
      liquiditySweep.sweepType === 'bullish_low_sweep_reclaim') &&
    accumulation.regime !== 'distribution' &&
    lastClose >= ind.ema21 * 0.988
  ) {
    stage = 'Building Momentum';
    confidence = divergence.bullishCount > 0 || liquiditySweep.reclaimedInsideRange ? 80 : 71;
    transitionReasonAr =
      'بداية تحوّل الزخم الصاعد من قاعدة سعرية (MACD/RSI أو استرداد سيولة)';
    transitionReasonEn =
      'Early momentum inflection turning upward with bullish flow/divergence';
  }
  // 8. Compression (Stage 2)
  else if (
    !squeeze.illiquidDeadMarket &&
    (squeeze.isSqueezeOn || squeeze.bbWidthPercentile <= 30 || squeeze.atrPercentile <= 30)
  ) {
    stage = 'Compression';
    confidence = squeeze.isSqueezeOn ? 82 : 70;
    transitionReasonAr = `انضغاط تاريخي للتذبذب (BB ${squeeze.bbWidthPercentile.toFixed(0)}%) يسبق حركة قوية محتملة`;
    transitionReasonEn = `Volatility compression (BB ${squeeze.bbWidthPercentile.toFixed(0)}th pct) ahead of expansion`;
  }
  // 9. Accumulation (Stage 1)
  else {
    stage = 'Accumulation';
    confidence =
      accumulation.regime === 'accumulation'
        ? Math.min(85, Math.max(60, accumulation.accumulationScore))
        : 48;
    transitionReasonAr =
      accumulation.regime === 'accumulation'
        ? 'تجميع مؤسسي تدريجي مع استقرار السعر وارتفاع قيعان التداول'
        : 'مراقبة قاعدة التداول وتكوين السيولة قبل تشكّل الضغط';
    transitionReasonEn =
      accumulation.regime === 'accumulation'
        ? 'Base accumulation detected with absorbed demand and controlled range'
        : 'Baseline monitoring inside range prior to compression';
  }

  const meta = STAGE_META[stage];

  return {
    stage,
    stageAr: meta.labelAr,
    stageEn: meta.labelEn,
    stageOrder: meta.order,
    confidence: Math.round(Math.max(10, Math.min(98, confidence))),
    nearestResistance,
    distanceToBreakoutPct,
    invalidationLevel,
    transitionReasonAr,
    transitionReasonEn,
  };
}
