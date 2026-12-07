import type {
  BookTickerSnapshot,
  Candle,
  ConditionItem,
  EarlyDetectionClass,
  EarlyDetectionResult,
  ExplosionConfig,
  IgnitionConfluenceResult,
  IgnitionStage,
  IgnitionStrategyVote,
  IndicatorSnapshot,
  InvestmentHorizonEval,
  InvestmentHorizonId,
  InvestmentOutlookResult,
  MultiTimeframeResult,
  PreBreakoutPhase,
  PumpCandidateResult,
  PumpCandidateStage,
  ScalpingExplosionPhase,
  ScalpingExplosionResult,
  SignalLadderPhase,
  StrategyEvaluation,
  TechnicalReferenceLevels,
  Timeframe,
  TimeframeBiasRow,
} from './types.ts';

function splitConditions(conditions: ConditionItem[]) {
  const metConditions = conditions.filter((c) => c.met);
  const unmetConditions = conditions.filter((c) => !c.met);
  const score = Math.min(
    100,
    conditions.reduce((sum, c) => sum + (c.met ? c.points : 0), 0)
  );
  return {
    score,
    metConditions,
    unmetConditions,
    reasonsAr: metConditions.map((c) =>
      c.detail ? `${c.labelAr} (${c.detail})` : c.labelAr
    ),
    reasonsEn: metConditions.map((c) =>
      c.detail ? `${c.labelEn} (${c.detail})` : c.labelEn
    ),
  };
}

export function evaluateExplosion(
  ind: IndicatorSnapshot,
  config: ExplosionConfig
): StrategyEvaluation {
  const conditions: ConditionItem[] = [
    {
      key: 'rsi_oversold',
      labelAr: `تشبع بيعي RSI أقل من ${config.rsiThreshold}`,
      labelEn: `RSI oversold below ${config.rsiThreshold}`,
      met: ind.rsi < config.rsiThreshold,
      points: 25,
      maxPoints: 25,
      detail: `RSI ${ind.rsi.toFixed(1)}`,
    },
    {
      key: 'bb_lower_test',
      labelAr: 'السعر أسفل الحد السفلي لبولينجر أو اختبره',
      labelEn: 'Price closed below or tested lower Bollinger Band',
      met:
        Number.isFinite(ind.bollinger.lower) &&
        (ind.lastClose <= ind.bollinger.lower || ind.lastLow <= ind.bollinger.lower),
      points: 20,
      maxPoints: 20,
    },
    {
      key: 'stoch_oversold',
      labelAr: 'Stochastic RSI في منطقة منخفضة (< 15)',
      labelEn: 'Stochastic RSI in oversold zone (< 15)',
      met: ind.stochRsi < 15,
      points: 10,
      maxPoints: 10,
      detail: `${ind.stochRsi.toFixed(1)}`,
    },
    {
      key: 'volume_spike',
      labelAr: `حجم التداول أعلى من المتوسط (${config.relVolThreshold}x+)`,
      labelEn: `Volume above average (${config.relVolThreshold}x+)`,
      met: ind.volumeRatio20 >= config.relVolThreshold,
      points: 15,
      maxPoints: 15,
      detail: `${ind.volumeRatio20.toFixed(2)}x`,
    },
    {
      key: 'macd_improving',
      labelAr: 'تحسن زخم MACD أو تقلص السلبية',
      labelEn: 'MACD momentum improving',
      met: ind.macd.improving,
      points: 10,
      maxPoints: 10,
    },
    {
      key: 'bullish_candle',
      labelAr: 'شمعة انعكاسية صاعدة أو مطرقة',
      labelEn: 'Bullish reversal candle or hammer',
      met: ind.bullCandle || ind.hammer || ind.engulfing,
      points: 10,
      maxPoints: 10,
    },
    {
      key: 'near_support',
      labelAr: 'السعر قرب مستوى دعم محلي',
      labelEn: 'Price near local support level',
      met: ind.nearSupport,
      points: 10,
      maxPoints: 10,
    },
  ];

  const { score, metConditions, unmetConditions, reasonsAr, reasonsEn } =
    splitConditions(conditions);

  const negativeFactorsAr: string[] = [];
  const negativeFactorsEn: string[] = [];

  if (ind.lastClose < ind.ema50 && ind.ema9 < ind.ema21) {
    negativeFactorsAr.push('الاتجاه العام لا يزال هابطاً أسفل المتوسطات');
    negativeFactorsEn.push('Broader trend remains bearish below moving averages');
  }
  if (!ind.bullCandle && !ind.hammer && !ind.engulfing) {
    negativeFactorsAr.push('لم تتأكد شمعة انعكاسية مغلقة بعد');
    negativeFactorsEn.push('No confirmed closed bullish reversal candle yet');
  }
  if (ind.volumeRatio20 < 1.0) {
    negativeFactorsAr.push('سيولة التداول أقل من متوسط 20 شمعة');
    negativeFactorsEn.push('Volume below 20-bar average');
  }

  let phase = 'weak';
  let phaseAr = 'إشارة ضعيفة';
  let phaseEn = 'Weak';
  if (score >= 70 && (ind.bullCandle || ind.hammer || ind.engulfing)) {
    phase = 'rebound_trigger';
    phaseAr = 'بوادر ارتداد مع شمعة تأكيد';
    phaseEn = 'Rebound Watch with Reversal Candle';
  } else if (score >= 50) {
    phase = 'oversold_watch';
    phaseAr = 'تشبع بيعي قيد المراقبة';
    phaseEn = 'Oversold Watch';
  }

  return {
    strategy: 'explosion',
    score,
    timeframe: config.timeframe,
    phase,
    phaseAr,
    phaseEn,
    metConditions,
    unmetConditions,
    reasonsAr,
    reasonsEn,
    negativeFactorsAr,
    negativeFactorsEn,
  };
}

export function evaluatePreBreakout(
  candles: Candle[],
  ind: IndicatorSnapshot,
  timeframe: Timeframe
): StrategyEvaluation {
  const prev = candles[candles.length - 2] ?? candles[candles.length - 1];
  const emaGapPct =
    ind.ema21 > 0 ? Math.abs(ind.ema9 - ind.ema21) / ind.ema21 : 1;
  const bbCompressed =
    Number.isFinite(ind.bollinger.avgWidth) &&
    ind.bollinger.avgWidth > 0 &&
    (ind.bollinger.width < ind.bollinger.avgWidth * 0.88 ||
      ind.bollinger.widthPercentile <= 35);
  const inUpperHalf =
    Number.isFinite(ind.bollinger.mid) &&
    ind.lastClose >= ind.bollinger.mid &&
    ind.lastClose <= ind.bollinger.upper * 1.003;
  const nearUpper =
    Number.isFinite(ind.bollinger.upper) &&
    ind.lastClose >= ind.bollinger.mid &&
    (ind.bollinger.upper - ind.lastClose) / Math.max(1e-12, ind.lastClose) <=
      0.016 &&
    ind.lastClose <= ind.bollinger.upper;
  const atrStable = ind.atrPct >= 0.12 && ind.atrPct <= 3.2;

  const conditions: ConditionItem[] = [
    {
      key: 'bb_compression',
      labelAr: 'انكماش عرض Bollinger مقارنة بمتوسطه',
      labelEn: 'Bollinger Band Width Compression',
      met: bbCompressed,
      points: 25,
      maxPoints: 25,
      detail: `P${Math.round(ind.bollinger.widthPercentile)}`,
    },
    {
      key: 'near_bb_upper',
      labelAr: 'قرب السعر من الحد العلوي لبولينجر دون اختراق',
      labelEn: 'Price near upper Bollinger Band prior to breakout',
      met: nearUpper,
      points: 15,
      maxPoints: 15,
    },
    {
      key: 'upper_half_hold',
      labelAr: 'تمركز السعر في النصف العلوي لبولينجر',
      labelEn: 'Price holding in upper half of Bollinger Bands',
      met: inUpperHalf,
      points: 5,
      maxPoints: 5,
    },
    {
      key: 'ema_convergence',
      labelAr: 'تقارب EMA 9 و EMA 21',
      labelEn: 'EMA 9 & EMA 21 convergence',
      met: emaGapPct <= 0.012,
      points: 15,
      maxPoints: 15,
      detail: `${(emaGapPct * 100).toFixed(2)}%`,
    },
    {
      key: 'ema9_above_21',
      labelAr: 'EMA 9 عند أو فوق EMA 21',
      labelEn: 'EMA 9 at or above EMA 21',
      met: ind.ema9 >= ind.ema21 * 0.998,
      points: 5,
      maxPoints: 5,
    },
    {
      key: 'rsi_zone',
      labelAr: 'RSI ضمن نطاق التجميع (45–62)',
      labelEn: 'RSI within pre-breakout range (45–62)',
      met: ind.rsi >= 45 && ind.rsi <= 62,
      points: 10,
      maxPoints: 10,
      detail: `${ind.rsi.toFixed(1)}`,
    },
    {
      key: 'macd_hist_improving',
      labelAr: 'تحسن MACD Histogram',
      labelEn: 'MACD Histogram improving',
      met: ind.macd.histogram > ind.macd.prevHistogram,
      points: 10,
      maxPoints: 10,
    },
    {
      key: 'volume_improving',
      labelAr: 'ارتفاع نسبي أو تراكم في حجم التداول',
      labelEn: 'Relative volume expansion or accumulation',
      met: ind.volumeRatio20 >= 1.15 || ind.volumeAccumulating,
      points: 10,
      maxPoints: 10,
      detail: `${ind.volumeRatio20.toFixed(2)}x`,
    },
    {
      key: 'atr_stable',
      labelAr: 'استقرار أو انخفاض التذبذب (ATR)',
      labelEn: 'Low or stable ATR volatility',
      met: atrStable,
      points: 5,
      maxPoints: 5,
      detail: `${ind.atrPct.toFixed(2)}%`,
    },
  ];

  const { score, metConditions, unmetConditions, reasonsAr, reasonsEn } =
    splitConditions(conditions);

  // Explicit 5-state classification
  const brokeAboveResistance = ind.lastClose > ind.resistance * 1.001;
  const prevWickedAbove =
    prev.h > ind.resistance && prev.c <= ind.resistance;
  const currentWickedFailed =
    ind.lastHigh > ind.resistance * 1.002 && ind.lastClose <= ind.resistance;

  let prePhase: PreBreakoutPhase = 'compression_only';
  let phaseAr = 'ضغط سعري فقط';
  let phaseEn = 'Compression Only';

  if (
    currentWickedFailed ||
    (prevWickedAbove && ind.lastClose < ind.resistance)
  ) {
    prePhase = 'failed_breakout';
    phaseAr = 'اختراق فاشل أو عودة داخل النطاق';
    phaseEn = 'Failed Breakout / Return Inside Range';
  } else if (
    brokeAboveResistance &&
    ind.volumeRatio20 >= 1.35 &&
    ind.lastClose > ind.bollinger.upper * 0.995
  ) {
    prePhase = 'confirmed_breakout';
    phaseAr = 'اختراق مؤكد بإغلاق شمعة';
    phaseEn = 'Confirmed Breakout on Candle Close';
  } else if (
    (ind.nearResistance || nearUpper) &&
    ind.macd.histogram > ind.macd.prevHistogram
  ) {
    prePhase = 'near_breakout';
    phaseAr = 'اقتراب من الاختراق';
    phaseEn = 'Near Breakout';
  } else if (
    bbCompressed &&
    (ind.macd.histogram > ind.macd.prevHistogram || ind.volumeAccumulating)
  ) {
    prePhase = 'compression_momentum';
    phaseAr = 'ضغط مع تحسن الزخم';
    phaseEn = 'Compression with Improving Momentum';
  }

  const negativeFactorsAr: string[] = [];
  const negativeFactorsEn: string[] = [];
  if (prePhase === 'failed_breakout') {
    negativeFactorsAr.push('رصد ارتداد للداخل بعد اختبار المقاومة (احتمال فشل الاختراق)');
    negativeFactorsEn.push('Price slipped back inside range after testing resistance');
  }
  if (!bbCompressed) {
    negativeFactorsAr.push('التذبذب لم ينكمش بما يكفي مقارنة بمتوسط بولينجر');
    negativeFactorsEn.push('Bollinger width has not compressed below historical average');
  }
  if (ind.volumeRatio20 < 1.0) {
    negativeFactorsAr.push('الحجم الحالي لا يزال أضعف من المتوسط');
    negativeFactorsEn.push('Volume remains below 20-bar average');
  }

  return {
    strategy: 'preBreakout',
    score,
    timeframe,
    phase: prePhase,
    phaseAr,
    phaseEn,
    metConditions,
    unmetConditions,
    reasonsAr,
    reasonsEn,
    negativeFactorsAr,
    negativeFactorsEn,
  };
}

export function evaluateMomentum(
  candles: Candle[],
  ind: IndicatorSnapshot,
  timeframe: Timeframe
): StrategyEvaluation {
  const prev = candles[candles.length - 2] ?? candles[candles.length - 1];
  const priceChangeBarPct =
    prev.c > 0 ? ((ind.lastClose - prev.c) / prev.c) * 100 : 0;
  const ema200Valid = Number.isFinite(ind.ema200);
  const emaStack =
    ind.ema9 > ind.ema21 &&
    ind.ema21 > ind.ema50 &&
    (!ema200Valid || ind.ema50 > ind.ema200);
  const brokePriorHigh = ind.lastClose > ind.priorHigh * 0.998;
  const overextended =
    ind.rsi > 76 ||
    priceChangeBarPct > 6.5 ||
    (Number.isFinite(ind.bollinger.upper) &&
      ind.lastClose > ind.bollinger.upper * 1.035);

  const conditions: ConditionItem[] = [
    {
      key: 'ema_alignment',
      labelAr: 'ترتيب صاعد للمتوسطات EMA 9 > 21 > 50 > 200',
      labelEn: 'Bullish EMA stack (9 > 21 > 50 > 200)',
      met: emaStack,
      points: 20,
      maxPoints: 20,
    },
    {
      key: 'rsi_momentum',
      labelAr: 'RSI في نطاق زخم صاعد صحي (52–74)',
      labelEn: 'RSI in healthy bullish momentum zone (52–74)',
      met: ind.rsi >= 52 && ind.rsi <= 74,
      points: 15,
      maxPoints: 15,
      detail: `${ind.rsi.toFixed(1)}`,
    },
    {
      key: 'macd_positive',
      labelAr: 'MACD إيجابي ومتسارع',
      labelEn: 'MACD positive and accelerating',
      met: ind.macd.line > ind.macd.signal && ind.macd.histogram > 0,
      points: 15,
      maxPoints: 15,
    },
    {
      key: 'volume_surge',
      labelAr: 'نسبة الحجم أعلى من 1.4x',
      labelEn: 'Volume ratio above 1.4x',
      met: ind.volumeRatio20 >= 1.4,
      points: 20,
      maxPoints: 20,
      detail: `${ind.volumeRatio20.toFixed(2)}x`,
    },
    {
      key: 'above_vwap',
      labelAr: 'السعر أعلى من VWAP',
      labelEn: 'Price trading above VWAP',
      met: ind.lastClose > ind.vwap,
      points: 15,
      maxPoints: 15,
    },
    {
      key: 'prior_high_break',
      labelAr: 'اختراق أو اختبار القمة السابقة',
      labelEn: 'Breaking or testing prior 50-bar high',
      met: brokePriorHigh,
      points: 15,
      maxPoints: 15,
    },
  ];

  const { score, metConditions, unmetConditions, reasonsAr, reasonsEn } =
    splitConditions(conditions);

  const negativeFactorsAr: string[] = [];
  const negativeFactorsEn: string[] = [];

  if (overextended) {
    negativeFactorsAr.push(
      'حركة سعرية مفرطة / تشبع شرائي قد يرفع احتمالية جني الأرباح أو التراجع'
    );
    negativeFactorsEn.push(
      'Overextended move / overbought territory increases pullback risk'
    );
  }
  if (ind.atrPct > 4.5) {
    negativeFactorsAr.push(`تذبذب ATR مرتفع (${ind.atrPct.toFixed(2)}%)`);
    negativeFactorsEn.push(`Elevated ATR volatility (${ind.atrPct.toFixed(2)}%)`);
  }

  let phase = 'weak_momentum';
  let phaseAr = 'زخم ضعيف';
  let phaseEn = 'Weak Momentum';

  if (overextended && score >= 55) {
    phase = 'overextended';
    phaseAr = 'حركة مفرطة — الحذر من المطاردة';
    phaseEn = 'Overextended Move — Elevated Pullback Risk';
  } else if (score >= 70) {
    phase = 'healthy_momentum';
    phaseAr = 'زخم صاعد صحي ومتوافق';
    phaseEn = 'Healthy Aligned Momentum';
  } else if (score >= 45) {
    phase = 'building';
    phaseAr = 'زخم قيد التشكل';
    phaseEn = 'Building Momentum';
  }

  return {
    strategy: 'momentum',
    score,
    timeframe,
    phase,
    phaseAr,
    phaseEn,
    metConditions,
    unmetConditions,
    reasonsAr,
    reasonsEn,
    negativeFactorsAr,
    negativeFactorsEn,
  };
}

export function evaluateScalping(
  ind: IndicatorSnapshot,
  timeframe: Timeframe
): StrategyEvaluation {
  const conditions: ConditionItem[] = [
    {
      key: 'ema_9_21',
      labelAr: 'توافق EMA 9 أعلى من EMA 21',
      labelEn: 'EMA 9 aligned above EMA 21',
      met: ind.ema9 > ind.ema21,
      points: 20,
      maxPoints: 20,
    },
    {
      key: 'above_vwap',
      labelAr: 'السعر أعلى من VWAP',
      labelEn: 'Price above VWAP',
      met: ind.lastClose > ind.vwap,
      points: 15,
      maxPoints: 15,
    },
    {
      key: 'rsi_scalp',
      labelAr: 'RSI بين 45 و 68',
      labelEn: 'RSI between 45 and 68',
      met: ind.rsi >= 45 && ind.rsi <= 68,
      points: 15,
      maxPoints: 15,
      detail: `${ind.rsi.toFixed(1)}`,
    },
    {
      key: 'high_rel_vol',
      labelAr: 'حجم نسبي مرتفع (> 1.3x)',
      labelEn: 'High relative volume (> 1.3x)',
      met: ind.volumeRatio20 >= 1.3,
      points: 20,
      maxPoints: 20,
      detail: `${ind.volumeRatio20.toFixed(2)}x`,
    },
    {
      key: 'macd_positive',
      labelAr: 'MACD إيجابي',
      labelEn: 'MACD positive',
      met: ind.macd.line > ind.macd.signal,
      points: 10,
      maxPoints: 10,
    },
    {
      key: 'above_ema200',
      labelAr: 'السعر أعلى من EMA 200',
      labelEn: 'Price above EMA 200',
      met: Number.isFinite(ind.ema200) && ind.lastClose > ind.ema200,
      points: 10,
      maxPoints: 10,
    },
    {
      key: 'atr_range',
      labelAr: 'ATR ضمن النطاق المحدد (0.08% – 1.5%)',
      labelEn: 'ATR% within scalping range (0.08% – 1.5%)',
      met: ind.atrPct >= 0.08 && ind.atrPct <= 1.5,
      points: 10,
      maxPoints: 10,
      detail: `${ind.atrPct.toFixed(2)}%`,
    },
  ];

  const { score, metConditions, unmetConditions, reasonsAr, reasonsEn } =
    splitConditions(conditions);

  const negativeFactorsAr: string[] = [];
  const negativeFactorsEn: string[] = [];
  if (ind.atrPct < 0.08) {
    negativeFactorsAr.push('تذبذب السعر منخفض جداً للسكالبينج');
    negativeFactorsEn.push('ATR volatility too low for scalping');
  } else if (ind.atrPct > 1.5) {
    negativeFactorsAr.push('تذبذب السعر مرتفع وقد يزيد الانزلاق');
    negativeFactorsEn.push('ATR volatility elevated above scalping band');
  }

  let phase = 'inactive';
  let phaseAr = 'غير مكتمل';
  let phaseEn = 'Incomplete';
  if (score >= 70) {
    phase = 'scalp_ready';
    phaseAr = 'توافق سكالبينج مرتفع';
    phaseEn = 'Scalping Setup Aligned';
  } else if (score >= 45) {
    phase = 'scalp_watch';
    phaseAr = 'مراقبة سكالبينج';
    phaseEn = 'Scalping Watch';
  }

  return {
    strategy: 'scalping',
    score,
    timeframe,
    phase,
    phaseAr,
    phaseEn,
    metConditions,
    unmetConditions,
    reasonsAr,
    reasonsEn,
    negativeFactorsAr,
    negativeFactorsEn,
  };
}

export function evaluateBreakout(
  candles: Candle[],
  ind: IndicatorSnapshot,
  timeframe: Timeframe
): StrategyEvaluation {
  const closedAboveResistance = ind.lastClose > ind.resistance;
  const bbExpanding =
    Number.isFinite(ind.bollinger.avgWidth) &&
    ind.bollinger.width > ind.bollinger.avgWidth * 1.05;
  const trendAligned =
    ind.lastClose > ind.ema50 &&
    (!Number.isFinite(ind.ema200) || ind.ema50 >= ind.ema200 * 0.99);

  // False breakout heuristics: broke high intrabar but closed back below resistance, OR closed above with weak volume & huge upper wick
  const intrabarRejection =
    ind.lastHigh > ind.resistance && ind.lastClose <= ind.resistance;
  const weakVolumeBreak = closedAboveResistance && ind.volumeRatio20 < 1.25;
  const excessiveUpperWick = closedAboveResistance && ind.upperWickRatio > 0.45;
  const falseBreakoutRisk =
    intrabarRejection || weakVolumeBreak || excessiveUpperWick;

  const conditions: ConditionItem[] = [
    {
      key: 'closed_above_resistance',
      labelAr: 'إغلاق شمعة مؤكدة فوق المقاومة السابقة',
      labelEn: 'Closed candle above prior resistance',
      met: closedAboveResistance,
      points: 30,
      maxPoints: 30,
    },
    {
      key: 'volume_confirm',
      labelAr: 'حجم التداول أكبر من المتوسط (1.4x+)',
      labelEn: 'Volume confirmation (> 1.4x average)',
      met: ind.volumeRatio20 >= 1.4,
      points: 20,
      maxPoints: 20,
      detail: `${ind.volumeRatio20.toFixed(2)}x`,
    },
    {
      key: 'bb_expansion',
      labelAr: 'اتساع نطاق Bollinger Bands',
      labelEn: 'Bollinger Bands expanding',
      met: bbExpanding,
      points: 15,
      maxPoints: 15,
    },
    {
      key: 'macd_improving',
      labelAr: 'تحسن MACD مع الاختراق',
      labelEn: 'MACD improving on breakout',
      met: ind.macd.improving && ind.macd.line > ind.macd.signal,
      points: 15,
      maxPoints: 15,
    },
    {
      key: 'ema_trend',
      labelAr: 'توافق الاتجاه مع EMA 50 و EMA 200',
      labelEn: 'Trend alignment with EMA 50 & EMA 200',
      met: trendAligned,
      points: 10,
      maxPoints: 10,
    },
    {
      key: 'low_false_break_risk',
      labelAr: 'سلامة الاختراق من علامات الكسر الكاذب',
      labelEn: 'Clean close without false-breakout rejection',
      met: closedAboveResistance && !falseBreakoutRisk,
      points: 10,
      maxPoints: 10,
    },
  ];

  const { score, metConditions, unmetConditions, reasonsAr, reasonsEn } =
    splitConditions(conditions);

  const negativeFactorsAr: string[] = [];
  const negativeFactorsEn: string[] = [];
  if (intrabarRejection) {
    negativeFactorsAr.push('اختراق لحظي عاد ليغلق أسفل المقاومة (اختراق كاذب محتمل)');
    negativeFactorsEn.push('Intraday spike closed back below resistance (false breakout warning)');
  }
  if (weakVolumeBreak) {
    negativeFactorsAr.push('اختراق بحجم تداول غير كافٍ مقارنة بالمتوسط');
    negativeFactorsEn.push('Breakout lacks sufficient volume confirmation');
  }
  if (excessiveUpperWick) {
    negativeFactorsAr.push('ذيل علوي طويل يدل على ضغط بيع عند الاختراق');
    negativeFactorsEn.push('Long upper wick indicates selling pressure at breakout');
  }

  let phase = 'no_breakout';
  let phaseAr = 'دون اختراق';
  let phaseEn = 'No Breakout';
  if (intrabarRejection || (closedAboveResistance && falseBreakoutRisk)) {
    phase = 'false_breakout_risk';
    phaseAr = 'مخاطر اختراق كاذب';
    phaseEn = 'False Breakout Risk';
  } else if (closedAboveResistance && score >= 75) {
    phase = 'breakout_confirmed';
    phaseAr = 'اختراق مؤكد بإغلاق الشمعة';
    phaseEn = 'Breakout Confirmed';
  } else if (ind.nearResistance) {
    phase = 'testing_resistance';
    phaseAr = 'يختبر المقاومة';
    phaseEn = 'Testing Resistance';
  }

  // Keep reference to candles length to avoid unused warning if needed
  void candles.length;

  return {
    strategy: 'breakout',
    score,
    timeframe,
    phase,
    phaseAr,
    phaseEn,
    metConditions,
    unmetConditions,
    reasonsAr,
    reasonsEn,
    negativeFactorsAr,
    negativeFactorsEn,
  };
}

export function buildTimeframeBiasRow(
  timeframe: Timeframe,
  ind: IndicatorSnapshot
): TimeframeBiasRow {
  const emaAligned = ind.ema9 > ind.ema21 && ind.ema21 >= ind.ema50 * 0.998;
  const macdPositive = ind.macd.line > ind.macd.signal;
  const aboveVwap = ind.lastClose > ind.vwap;
  let bullPts = 0;
  if (ind.ema9 > ind.ema21) bullPts++;
  if (ind.lastClose > ind.ema50) bullPts++;
  if (macdPositive) bullPts++;
  if (aboveVwap) bullPts++;
  if (ind.rsi >= 50) bullPts++;

  const trend: TimeframeBiasRow['trend'] =
    bullPts >= 4 ? 'bullish' : bullPts <= 1 ? 'bearish' : 'neutral';

  return {
    timeframe,
    trend,
    rsi: ind.rsi,
    emaAligned,
    macdPositive,
    aboveVwap,
    bbCompressionPct: ind.bollinger.widthPercentile,
  };
}

export function evaluateMultiTimeframe(
  primaryTimeframe: Timeframe,
  confirmTimeframe: Timeframe,
  primaryInd: IndicatorSnapshot,
  confirmInd: IndicatorSnapshot,
  extraRows: TimeframeBiasRow[] = []
): MultiTimeframeResult {
  const primaryRow = buildTimeframeBiasRow(primaryTimeframe, primaryInd);
  const confirmRow = buildTimeframeBiasRow(confirmTimeframe, confirmInd);

  const rowMap = new Map<Timeframe, TimeframeBiasRow>();
  rowMap.set(primaryTimeframe, primaryRow);
  rowMap.set(confirmTimeframe, confirmRow);
  for (const r of extraRows) {
    if (!rowMap.has(r.timeframe)) rowMap.set(r.timeframe, r);
  }
  const rows = Array.from(rowMap.values());

  const aligned =
    primaryRow.trend === 'bullish' && confirmRow.trend === 'bullish';
  const conflict =
    (primaryRow.trend === 'bullish' && confirmRow.trend === 'bearish') ||
    (primaryRow.trend === 'bearish' && confirmRow.trend === 'bullish');

  let score = 0;
  if (primaryRow.trend === 'bullish') score += 30;
  else if (primaryRow.trend === 'neutral') score += 15;

  if (confirmRow.trend === 'bullish') score += 35;
  else if (confirmRow.trend === 'neutral') score += 15;

  if (primaryRow.emaAligned && confirmRow.emaAligned) score += 15;
  if (primaryRow.macdPositive && confirmRow.macdPositive) score += 10;
  if (primaryRow.aboveVwap && confirmRow.aboveVwap) score += 10;

  if (conflict) score = Math.max(0, score - 25);

  let conflictSummaryAr = 'توافق إيجابي بين الإطار الرئيسي وإطار التأكيد';
  let conflictSummaryEn =
    'Positive alignment between primary and confirmation timeframes';

  if (conflict) {
    conflictSummaryAr = `تعارض واضح: ${primaryTimeframe} (${primaryRow.trend === 'bullish' ? 'صاعد' : 'هابط'}) مقابل ${confirmTimeframe} (${confirmRow.trend === 'bullish' ? 'صاعد' : 'هابط'})`;
    conflictSummaryEn = `Conflict detected: ${primaryTimeframe} (${primaryRow.trend}) vs ${confirmTimeframe} (${confirmRow.trend})`;
  } else if (!aligned) {
    conflictSummaryAr = `توافق جزئي أو حياد بين ${primaryTimeframe} و${confirmTimeframe}`;
    conflictSummaryEn = `Partial or neutral alignment between ${primaryTimeframe} and ${confirmTimeframe}`;
  }

  return {
    score: Math.min(100, score),
    primaryTimeframe,
    confirmTimeframe,
    aligned,
    conflictSummaryAr,
    conflictSummaryEn,
    rows,
  };
}

/**
 * Independent Advanced Early Detection Engine
 * Combines Volatility Compression Percentile, Volume Accumulation (20/50),
 * Momentum Shift, Converging Price Structure, MTF Confirmation,
 * Closed-Candle Breakout Confirmation, and False Breakout Detection.
 */
export function evaluateEarlyDetection(
  candles: Candle[],
  timeframe: Timeframe,
  ind: IndicatorSnapshot,
  confirmTimeframe: Timeframe,
  confirmInd: IndicatorSnapshot
): EarlyDetectionResult {
  const confirmRow = buildTimeframeBiasRow(confirmTimeframe, confirmInd);
  const mtfAligned =
    confirmRow.trend === 'bullish' ||
    (confirmInd.ema9 >= confirmInd.ema21 && confirmInd.rsi >= 48);

  const mtfConflict =
    confirmRow.trend === 'bearish' && confirmInd.rsi < 44;

  const bbCompressedPercentile = ind.bollinger.widthPercentile <= 30;
  const volAccumulating =
    ind.volumeAccumulating ||
    (ind.volumeRatio20 >= 1.2 && ind.volumeRatio50 >= 1.15);
  const momentumShifting =
    ind.macd.histogram > ind.macd.prevHistogram &&
    ind.rsi >= 46 &&
    ind.rsi <= 68 &&
    ind.ema9SlopePct > 0;
  const tightBelowResistance =
    ind.convergingStructure ||
    (ind.nearResistance && ind.lastClose <= ind.resistance);

  const closedAboveRes = ind.lastClose > ind.resistance * 1.001;
  const prev = candles[candles.length - 2] ?? candles[candles.length - 1];
  const earlierSlice = candles.slice(-22, -2);
  const priorResBeforePrev = earlierSlice.length
    ? Math.max(...earlierSlice.map((c) => c.h))
    : ind.resistance;
  const prevTestedAndReverted =
    (prev.h > priorResBeforePrev * 1.002 &&
      prev.c > priorResBeforePrev &&
      ind.lastClose <= priorResBeforePrev) ||
    (prev.h > priorResBeforePrev * 1.003 &&
      prev.c <= priorResBeforePrev &&
      ind.lastClose <= priorResBeforePrev);
  const currentFalseSpike =
    ind.lastHigh > ind.resistance * 1.003 && ind.lastClose <= ind.resistance;
  const lowVolBreakout = closedAboveRes && ind.volumeRatio20 < 1.3;
  const failedBreakout =
    prevTestedAndReverted || currentFalseSpike || lowVolBreakout;

  const highVolatilityRisk =
    ind.bollinger.widthPercentile >= 90 || ind.atrPct >= 4.5;

  const conditions: ConditionItem[] = [
    {
      key: 'volatility_compression',
      labelAr: 'انضغاط التقلب ضمن أدنى 30% تاريخياً (BB Width Percentile)',
      labelEn: 'Volatility compression in bottom 30th percentile',
      met: bbCompressedPercentile,
      points: 20,
      maxPoints: 20,
      detail: `P${Math.round(ind.bollinger.widthPercentile)}`,
    },
    {
      key: 'volume_accumulation',
      labelAr: 'تراكم حجم التداول مقارنة بمتوسط 20 و 50 شمعة',
      labelEn: 'Volume accumulation vs 20 & 50-bar averages',
      met: volAccumulating,
      points: 20,
      maxPoints: 20,
      detail: `${ind.volumeRatio20.toFixed(2)}x / ${ind.volumeRatio50.toFixed(2)}x`,
    },
    {
      key: 'momentum_shift',
      labelAr: 'تحول الزخم (MACD Hist + RSI + ميل EMA 9/21)',
      labelEn: 'Momentum shift (MACD Hist + RSI + EMA slopes)',
      met: momentumShifting,
      points: 20,
      maxPoints: 20,
      detail: `RSI ${ind.rsi.toFixed(1)}`,
    },
    {
      key: 'price_structure',
      labelAr: 'بنية سعرية متقاربة وضغط أسفل المقاومة',
      labelEn: 'Converging price structure below resistance',
      met: tightBelowResistance,
      points: 15,
      maxPoints: 15,
    },
    {
      key: 'mtf_confirm',
      labelAr: `توافق الإطار الأعلى (${confirmTimeframe})`,
      labelEn: `Higher timeframe (${confirmTimeframe}) confirmation`,
      met: mtfAligned,
      points: 15,
      maxPoints: 15,
    },
    {
      key: 'breakout_clean',
      labelAr: 'تأكيد إغلاق فوق المقاومة أو جاهزية نظيفة للاختراق',
      labelEn: 'Confirmed close above resistance or clean setup',
      met: (closedAboveRes && !failedBreakout) || (ind.nearResistance && !failedBreakout),
      points: 10,
      maxPoints: 10,
    },
  ];

  const { score: rawScore, metConditions, unmetConditions, reasonsAr, reasonsEn } =
    splitConditions(conditions);

  let score = rawScore;
  const negativeFactorsAr: string[] = [];
  const negativeFactorsEn: string[] = [];

  if (mtfConflict) {
    score = Math.max(0, score - 15);
    negativeFactorsAr.push(
      `تعارض مع الإطار الأعلى ${confirmTimeframe}: الاتجاه العام لا يزال هابطاً`
    );
    negativeFactorsEn.push(
      `Conflict with higher timeframe ${confirmTimeframe}: macro trend remains bearish`
    );
  }
  if (failedBreakout) {
    score = Math.max(0, score - 20);
    negativeFactorsAr.push(
      lowVolBreakout
        ? 'اختراق للمقاومة بحجم تداول غير كافٍ (احتمال كسر كاذب)'
        : 'عودة السعر داخل النطاق بعد اختبار المقاومة (اختراق فاشل)'
    );
    negativeFactorsEn.push(
      lowVolBreakout
        ? 'Breakout occurred on insufficient volume (false breakout risk)'
        : 'Price returned back inside range after testing resistance'
    );
  }
  if (highVolatilityRisk) {
    score = Math.max(0, score - 15);
    negativeFactorsAr.push(
      `تذبذب مرتفع للغاية (ATR ${ind.atrPct.toFixed(2)}% · P${Math.round(ind.bollinger.widthPercentile)})`
    );
    negativeFactorsEn.push(
      `High volatility expansion risk (ATR ${ind.atrPct.toFixed(2)}%)`
    );
  }

  let classification: EarlyDetectionClass = 'Early Watch';
  let classificationAr = 'مراقبة مبكرة';
  let confirmationStatus: EarlyDetectionResult['confirmationStatus'] =
    'unconfirmed';
  let confirmationStatusAr = 'غير مؤكد بعد';

  if (failedBreakout) {
    classification = 'Failed Breakout';
    classificationAr = 'اختراق فاشل';
    confirmationStatus = 'failed';
    confirmationStatusAr = 'فشل تأكيد الاختراق';
  } else if (highVolatilityRisk && !closedAboveRes) {
    classification = 'High Volatility Risk';
    classificationAr = 'مخاطر تذبذب مرتفع';
    confirmationStatus = 'unconfirmed';
    confirmationStatusAr = 'تذبذب مرتفع دون تأكيد';
  } else if (
    closedAboveRes &&
    ind.volumeRatio20 >= 1.3 &&
    mtfAligned &&
    !failedBreakout
  ) {
    classification = 'Breakout Confirmed';
    classificationAr = 'اختراق مؤكد بإغلاق شمعة';
    confirmationStatus = 'confirmed';
    confirmationStatusAr = 'مؤكد بإغلاق شمعة وحجم تداول';
  } else if (
    (ind.nearResistance || tightBelowResistance) &&
    momentumShifting &&
    score >= 60
  ) {
    classification = 'Near Breakout';
    classificationAr = 'قريب من مستوى الاختراق';
    confirmationStatus = 'pending';
    confirmationStatusAr = 'بانتظار إغلاق شمعة فوق المقاومة';
  } else if (momentumShifting || (volAccumulating && ind.rsi >= 45)) {
    classification = 'Building Momentum';
    classificationAr = 'زخم يتشكل';
    confirmationStatus = 'pending';
    confirmationStatusAr = 'تراكم زخم قبل الاختراق';
  }

  return {
    score,
    classification,
    classificationAr,
    timeframe,
    confirmTimeframe,
    mtfAligned,
    mtfConflictDetailAr: mtfConflict
      ? `تعارض في ${confirmTimeframe} (RSI ${confirmInd.rsi.toFixed(1)})`
      : null,
    mtfConflictDetailEn: mtfConflict
      ? `Conflict on ${confirmTimeframe} (RSI ${confirmInd.rsi.toFixed(1)})`
      : null,
    resistanceLevel: ind.resistance,
    volumeRatio: ind.volumeRatio20,
    volumeRatio50: ind.volumeRatio50,
    bbWidthPercentile: ind.bollinger.widthPercentile,
    rsi: ind.rsi,
    macdHistogram: ind.macd.histogram,
    atr: ind.atr,
    atrPct: ind.atrPct,
    confirmationStatus,
    confirmationStatusAr,
    reasonsAr,
    reasonsEn,
    negativeFactorsAr,
    negativeFactorsEn,
    metConditions,
    unmetConditions,
  };
}

/**
 * Scalping In-Explosion Engine ("السكالبينغ قيد الانفجار")
 * Detects short-term closed-candle momentum expansions with abnormal volume surge,
 * strong candle body vs ATR, micro-resistance / upper Bollinger breakout,
 * and fast EMA9/21 + VWAP alignment.
 */
export function evaluateScalpingExplosion(
  candles: Candle[],
  ind: IndicatorSnapshot,
  timeframe: Timeframe
): ScalpingExplosionResult {
  const last = candles[candles.length - 1];
  const prev = candles[candles.length - 2] ?? last;
  const barBody = Math.max(0, last.c - last.o);
  const impulseAtrMultiple = ind.atr > 0 ? barBody / ind.atr : 0;
  const priceExpansionPct =
    last.o > 0 ? ((last.c - last.o) / last.o) * 100 : 0;
  const vwapDistancePct =
    ind.vwap > 0 ? ((last.c - ind.vwap) / ind.vwap) * 100 : 0;

  const microLookback = candles.slice(-16, -1);
  const microResistance = microLookback.length
    ? Math.max(...microLookback.map((c) => c.h))
    : ind.resistance;
  const brokeMicroResistance = last.c > microResistance;
  const brokeUpperBand =
    Number.isFinite(ind.bollinger.upper) && last.c > ind.bollinger.upper;

  const strongVolumeSurge = ind.volumeRatio20 >= 1.8;
  const candleExpansion =
    last.c > last.o &&
    impulseAtrMultiple >= 0.85 &&
    ind.upperWickRatio <= 0.38;
  const fastTrendIgnition =
    ind.ema9 > ind.ema21 &&
    ind.ema9SlopePct > 0.03 &&
    last.c > ind.vwap;
  const macdAccelerating =
    ind.macd.histogram > 0 &&
    ind.macd.histogram > ind.macd.prevHistogram * 1.05 &&
    ind.rsi >= 52 &&
    ind.rsi <= 78;
  // Compare the previous candle with the earlier base, excluding that
  // candle itself. Comparing it with microResistance (which includes prev)
  // made this condition tautologically true for every finite candle.
  const priorBaseLookback = candles.slice(-17, -2);
  const priorBaseResistance = priorBaseLookback.length
    ? Math.max(...priorBaseLookback.map((c) => c.h))
    : Number.NEGATIVE_INFINITY;
  const priorBaseTight =
    ind.convergingStructure ||
    (priorBaseLookback.length > 0 && prev.h <= priorBaseResistance);

  const conditions: ConditionItem[] = [
    {
      key: 'scalp_vol_surge',
      labelAr: 'طفرة حجم تداول حادة على السكالبينغ (≥ 1.8x)',
      labelEn: 'Sharp scalping volume surge (≥ 1.8x)',
      met: strongVolumeSurge,
      points: 25,
      maxPoints: 25,
      detail: `${ind.volumeRatio20.toFixed(2)}x`,
    },
    {
      key: 'scalp_body_atr',
      labelAr: 'شمعة اندفاعية صاعدة تتجاوز 0.85x من ATR دون ذيل بيعي طويل',
      labelEn: 'Bullish impulse candle ≥ 0.85x ATR with clean close',
      met: candleExpansion,
      points: 20,
      maxPoints: 20,
      detail: `${impulseAtrMultiple.toFixed(2)}x ATR`,
    },
    {
      key: 'scalp_breakout',
      labelAr: 'اختراق المقاومة اللحظية أو الحد العلوي لبولينجر',
      labelEn: 'Closed above micro-resistance or upper Bollinger Band',
      met: brokeMicroResistance || brokeUpperBand,
      points: 20,
      maxPoints: 20,
    },
    {
      key: 'scalp_ema_vwap',
      labelAr: 'انطلاق EMA 9 فوق EMA 21 والسعر أعلى VWAP',
      labelEn: 'EMA 9 accelerating above EMA 21 & price above VWAP',
      met: fastTrendIgnition,
      points: 15,
      maxPoints: 15,
      detail: `${vwapDistancePct >= 0 ? '+' : ''}${vwapDistancePct.toFixed(2)}%`,
    },
    {
      key: 'scalp_macd_rsi',
      labelAr: 'تسارع MACD Histogram مع RSI بين 52 و 78',
      labelEn: 'MACD Histogram accelerating with RSI 52–78',
      met: macdAccelerating,
      points: 10,
      maxPoints: 10,
      detail: `RSI ${ind.rsi.toFixed(1)}`,
    },
    {
      key: 'scalp_base',
      labelAr: 'انطلاق من قاعدة سعرية متماسكة',
      labelEn: 'Launching out of a tight prior base',
      met: priorBaseTight,
      points: 10,
      maxPoints: 10,
    },
  ];

  const { score: rawScore, metConditions, unmetConditions, reasonsAr, reasonsEn } =
    splitConditions(conditions);

  let score = rawScore;
  const negativeFactorsAr: string[] = [];
  const negativeFactorsEn: string[] = [];

  const exhausted =
    ind.rsi > 79 ||
    ind.upperWickRatio > 0.45 ||
    impulseAtrMultiple > 2.8;

  if (ind.rsi > 79) {
    score = Math.max(0, score - 12);
    negativeFactorsAr.push(`تشبع شرائي لحظي مرتفع (RSI ${ind.rsi.toFixed(1)})`);
    negativeFactorsEn.push(`Short-term overbought stretch (RSI ${ind.rsi.toFixed(1)})`);
  }
  if (ind.upperWickRatio > 0.45) {
    score = Math.max(0, score - 15);
    negativeFactorsAr.push('ذيل علوي طويل يشير إلى جني أرباح عند القمة');
    negativeFactorsEn.push('Long upper wick shows rejection / profit-taking');
  }
  if (impulseAtrMultiple > 2.8) {
    negativeFactorsAr.push('شمعة ممتدة جداً (> 2.8x ATR) — خطر مطاردة السعر');
    negativeFactorsEn.push('Extended impulse (> 2.8x ATR) — high chasing risk');
  }
  if (ind.volumeRatio20 < 1.2) {
    negativeFactorsAr.push('حجم التداول غير كافٍ لتأكيد انفجار سكالبينغ');
    negativeFactorsEn.push('Insufficient volume to confirm scalping expansion');
  }

  let phase: ScalpingExplosionPhase = 'consolidating';
  let phaseAr = 'تجميع هادئ';
  let phaseEn = 'Consolidating';

  if (exhausted && score >= 50) {
    phase = 'overextended_exhaustion';
    phaseAr = 'انفجار متشبع — حذر من التراجع';
    phaseEn = 'Overextended — Pullback Risk';
  } else if (
    score >= 70 &&
    strongVolumeSurge &&
    candleExpansion &&
    (brokeMicroResistance || brokeUpperBand)
  ) {
    phase = 'exploding_now';
    phaseAr = 'قيد الانفجار الآن';
    phaseEn = 'Exploding Now';
  } else if (
    score >= 50 &&
    ind.volumeRatio20 >= 1.35 &&
    (ind.macd.improving || fastTrendIgnition)
  ) {
    phase = 'ignition_starting';
    phaseAr = 'بداية انفجار زخم';
    phaseEn = 'Ignition Starting';
  }

  return {
    score,
    phase,
    phaseAr,
    phaseEn,
    timeframe,
    impulseAtrMultiple,
    volumeSurgeRatio: ind.volumeRatio20,
    priceExpansionPct,
    vwapDistancePct,
    brokeMicroResistance,
    brokeUpperBand,
    rsi: ind.rsi,
    macdHistogram: ind.macd.histogram,
    reasonsAr,
    reasonsEn,
    negativeFactorsAr,
    negativeFactorsEn,
    metConditions,
    unmetConditions,
  };
}

export function computeEntryProximity(livePrice: number, entryPrice: number) {
  const distanceToEntryPct =
    entryPrice > 0 ? ((livePrice - entryPrice) / entryPrice) * 100 : 0;

  let entryProximityAr = 'قرب نقطة الدخول المرجعية';
  let entryProximityEn = 'Near Reference Entry';

  if (distanceToEntryPct >= -0.45 && distanceToEntryPct <= 0.55) {
    entryProximityAr = 'عند منطقة الدخول الآن';
    entryProximityEn = 'At Entry Zone Now';
  } else if (distanceToEntryPct > 0.55 && distanceToEntryPct <= 1.8) {
    entryProximityAr = `أعلى الدخول بـ +${distanceToEntryPct.toFixed(2)}%`;
    entryProximityEn = `+${distanceToEntryPct.toFixed(2)}% Above Entry`;
  } else if (distanceToEntryPct > 1.8) {
    entryProximityAr = `مبتعد +${distanceToEntryPct.toFixed(2)}% — بانتظار تهدئة`;
    entryProximityEn = `Extended +${distanceToEntryPct.toFixed(2)}% — Wait Pullback`;
  } else {
    entryProximityAr = `أسفل الدخول بـ ${distanceToEntryPct.toFixed(2)}%`;
    entryProximityEn = `${distanceToEntryPct.toFixed(2)}% Below Entry`;
  }

  return {
    distanceToEntryPct: Number(distanceToEntryPct.toFixed(2)),
    entryProximityAr,
    entryProximityEn,
  };
}

export function computeSignalLadderState(
  livePrice: number,
  refs: Pick<
    TechnicalReferenceLevels,
    'entryPrice' | 'watchZoneLow' | 'watchZoneHigh' | 'stopLoss' | 'tp1' | 'tp2' | 'tp3'
  >
): {
  ladderPhase: SignalLadderPhase;
  ladderLabelAr: string;
  ladderLabelEn: string;
  ladderProgressPct: number;
} {
  const { entryPrice, watchZoneLow, stopLoss, tp1, tp2, tp3 } = refs;
  const distPct =
    entryPrice > 0 ? ((livePrice - entryPrice) / entryPrice) * 100 : 0;

  let ladderPhase: SignalLadderPhase = 'waiting_pullback';
  let ladderLabelAr = 'بانتظار منطقة الدخول';
  let ladderLabelEn = 'Waiting Entry Zone';

  if (livePrice <= stopLoss) {
    ladderPhase = 'invalidated_sl';
    ladderLabelAr = 'كسر مستوى الستوب لوز';
    ladderLabelEn = 'Below Stop Loss';
  } else if (livePrice >= tp3) {
    ladderPhase = 'tp3_hit';
    ladderLabelAr = 'تم تحقيق الهدف TP3';
    ladderLabelEn = 'TP3 Reached';
  } else if (livePrice >= tp2) {
    ladderPhase = 'tp2_hit';
    ladderLabelAr = 'تم تحقيق الهدف TP2';
    ladderLabelEn = 'TP2 Reached';
  } else if (livePrice >= tp1) {
    ladderPhase = 'tp1_hit';
    ladderLabelAr = 'تم تحقيق الهدف TP1';
    ladderLabelEn = 'TP1 Reached';
  } else if (
    (livePrice >= watchZoneLow && livePrice <= entryPrice * 1.005) ||
    (distPct >= -0.45 && distPct <= 0.55)
  ) {
    ladderPhase = 'in_entry_zone';
    ladderLabelAr = 'في منطقة الدخول المثالية';
    ladderLabelEn = 'In Optimal Entry Zone';
  } else if (livePrice > entryPrice) {
    ladderPhase = 'running_above_entry';
    ladderLabelAr = `متحرك فوق الدخول (+${distPct.toFixed(2)}%)`;
    ladderLabelEn = `Running +${distPct.toFixed(2)}%`;
  } else {
    ladderPhase = 'waiting_pullback';
    ladderLabelAr = `أسفل الدخول (${distPct.toFixed(2)}%)`;
    ladderLabelEn = `Below Entry (${distPct.toFixed(2)}%)`;
  }

  // Normalized track: SL = 0%, Entry = 25%, TP1 = 50%, TP2 = 75%, TP3 = 100%
  const seg = (val: number, a: number, b: number, pctA: number, pctB: number) => {
    if (b <= a) return pctA;
    const ratio = Math.max(0, Math.min(1, (val - a) / (b - a)));
    return pctA + ratio * (pctB - pctA);
  };

  let ladderProgressPct = 25;
  if (livePrice <= stopLoss) {
    ladderProgressPct = 0;
  } else if (livePrice < entryPrice) {
    ladderProgressPct = seg(livePrice, stopLoss, entryPrice, 0, 25);
  } else if (livePrice < tp1) {
    ladderProgressPct = seg(livePrice, entryPrice, tp1, 25, 50);
  } else if (livePrice < tp2) {
    ladderProgressPct = seg(livePrice, tp1, tp2, 50, 75);
  } else if (livePrice < tp3) {
    ladderProgressPct = seg(livePrice, tp2, tp3, 75, 100);
  } else {
    ladderProgressPct = 100;
  }

  return {
    ladderPhase,
    ladderLabelAr,
    ladderLabelEn,
    ladderProgressPct: Number(ladderProgressPct.toFixed(1)),
  };
}

export interface IgnitionInput {
  scalpCandles: Candle[];
  scalpInd: IndicatorSnapshot;
  primaryInd: IndicatorSnapshot;
  scalpingExplosion: ScalpingExplosionResult;
  scalping: StrategyEvaluation;
  preBreakout: StrategyEvaluation;
  earlyDetection: EarlyDetectionResult;
  explosion: StrategyEvaluation;
  momentum: StrategyEvaluation;
  breakout: StrategyEvaluation;
  mtf: MultiTimeframeResult;
  livePrice: number;
  entryPrice: number;
  referenceLevels?: TechnicalReferenceLevels;
  book?: BookTickerSnapshot;
}

/**
 * Multi-Strategy Pre-Ignition & Explosion Entry Engine
 * Combines ALL 8 strategy engines beforehand + real Binance order-flow (taker buy ratio,
 * trade-count surge, and live bid/ask spread) to spotlight the *beginning* of an explosion
 * before RSI / ATR becomes overextended.
 */
export function evaluateIgnitionConfluence(
  input: IgnitionInput
): IgnitionConfluenceResult {
  const {
    scalpCandles,
    scalpInd,
    primaryInd,
    scalpingExplosion,
    scalping,
    preBreakout,
    earlyDetection,
    explosion,
    momentum,
    breakout,
    mtf,
    livePrice,
    entryPrice,
    book,
  } = input;

  const last = scalpCandles[scalpCandles.length - 1];
  const prevBars = scalpCandles.slice(-6, -1);
  const tradesWindow = scalpCandles.slice(-21, -1);

  const takerBuyPct =
    last && last.takerBuyVol !== undefined && last.v > 0
      ? (last.takerBuyVol / last.v) * 100
      : 50;

  const prevBuyRatios = prevBars
    .filter((c) => c.takerBuyVol !== undefined && c.v > 0)
    .map((c) => ((c.takerBuyVol || 0) / c.v) * 100);
  const prevTakerBuyPct = prevBuyRatios.length
    ? prevBuyRatios.reduce((a, b) => a + b, 0) / prevBuyRatios.length
    : 50;

  const avgTrades20 = tradesWindow.length
    ? tradesWindow.reduce((sum, c) => sum + (c.tradesCount || 0), 0) /
      tradesWindow.length
    : 0;
  const tradesSurgeRatio =
    last?.tradesCount && avgTrades20 > 0
      ? last.tradesCount / avgTrades20
      : scalpInd.volumeRatio20;

  // All 8 strategies vote in advance for entry readiness
  const strategyVotes: IgnitionStrategyVote[] = [
    {
      id: 'preBreakout',
      labelAr: 'ما قبل الاختراق',
      labelEn: 'Pre-Breakout',
      score: preBreakout.score,
      aligned:
        preBreakout.score >= 55 && preBreakout.phase !== 'failed_breakout',
    },
    {
      id: 'earlyDetection',
      labelAr: 'الكشف المبكر',
      labelEn: 'Early Detection',
      score: earlyDetection.score,
      aligned:
        earlyDetection.score >= 55 &&
        earlyDetection.classification !== 'Failed Breakout' &&
        earlyDetection.classification !== 'High Volatility Risk',
    },
    {
      id: 'scalping',
      labelAr: 'السكالبينغ',
      labelEn: 'Scalping',
      score: scalping.score,
      aligned: scalping.score >= 55,
    },
    {
      id: 'scalpingExplosion',
      labelAr: 'انفجار السكالب',
      labelEn: 'Scalp Explosion',
      score: scalpingExplosion.score,
      aligned:
        scalpingExplosion.score >= 45 &&
        scalpingExplosion.phase !== 'overextended_exhaustion',
    },
    {
      id: 'explosion',
      labelAr: 'RSI & بولينجر',
      labelEn: 'RSI & Bollinger',
      score: explosion.score,
      aligned:
        explosion.score >= 45 ||
        (primaryInd.rsi >= 42 &&
          primaryInd.rsi <= 67 &&
          (primaryInd.macd.improving || primaryInd.bollinger.widthPercentile <= 40)),
    },
    {
      id: 'momentum',
      labelAr: 'الزخم',
      labelEn: 'Momentum',
      score: momentum.score,
      aligned: momentum.score >= 50,
    },
    {
      id: 'breakout',
      labelAr: 'الاختراق',
      labelEn: 'Breakout',
      score: breakout.score,
      aligned:
        breakout.score >= 45 && breakout.phase !== 'false_breakout_risk',
    },
    {
      id: 'mtf',
      labelAr: 'توافق الأطر',
      labelEn: 'MTF Alignment',
      score: mtf.score,
      aligned: mtf.aligned || mtf.score >= 55,
    },
  ];

  const alignedStrategiesCount = strategyVotes.filter((v) => v.aligned).length;

  const compressedPriorBase =
    preBreakout.score >= 55 ||
    earlyDetection.bbWidthPercentile <= 35 ||
    scalpInd.bollinger.widthPercentile <= 35;
  const earlyOrderFlowBuy = takerBuyPct >= 53.5;
  const risingTakerBuy = takerBuyPct > prevTakerBuyPct + 1.5;
  const healthyVolSurge =
    scalpInd.volumeRatio20 >= 1.35 && scalpInd.volumeRatio20 <= 5.0;
  const tradesAccelerating = tradesSurgeRatio >= 1.3;
  const notOverextended =
    scalpInd.rsi <= 71 &&
    scalpingExplosion.impulseAtrMultiple <= 1.95 &&
    scalpInd.upperWickRatio <= 0.38 &&
    scalpingExplosion.phase !== 'overextended_exhaustion';
  const falseBreakRisk =
    earlyDetection.classification === 'Failed Breakout' ||
    breakout.phase === 'false_breakout_risk' ||
    preBreakout.phase === 'failed_breakout';
  const spreadOk = !book || book.spreadPct <= 0.18;

  let rawScore = 0;
  // 1. Pre-explosion readiness (max 25)
  if (compressedPriorBase) rawScore += 15;
  if (earlyDetection.score >= 55) rawScore += 10;

  // 2. Real Binance order-flow & volume ignition (max 30)
  if (earlyOrderFlowBuy) rawScore += 10;
  if (risingTakerBuy) rawScore += 4;
  if (healthyVolSurge) rawScore += 8;
  if (tradesAccelerating) rawScore += 8;

  // 3. Cross-strategy confluence (max 30)
  rawScore += Math.min(30, Math.round((alignedStrategiesCount / 8) * 30));

  // 4. Micro-structure timing & spread quality (max 15)
  if (notOverextended) rawScore += 8;
  if (spreadOk) rawScore += 4;
  if (scalpInd.lastClose > scalpInd.vwap && scalpInd.ema9 >= scalpInd.ema21) {
    rawScore += 3;
  }

  const warningsAr: string[] = [];
  const warningsEn: string[] = [];

  if (!notOverextended) {
    rawScore -= 22;
    warningsAr.push(
      `الشمعة متوسعة بالفعل (RSI ${scalpInd.rsi.toFixed(1)} · ${scalpingExplosion.impulseAtrMultiple.toFixed(2)}x ATR) — لا تطارد السعر`
    );
    warningsEn.push(
      `Already stretched (RSI ${scalpInd.rsi.toFixed(1)} · ${scalpingExplosion.impulseAtrMultiple.toFixed(2)}x ATR) — avoid chasing`
    );
  }
  if (falseBreakRisk) {
    rawScore -= 20;
    warningsAr.push('تحذير: علامات اختراق كاذب أو عودة أسفل المقاومة');
    warningsEn.push('Warning: false breakout or rejection back below resistance');
  }
  if (book && book.spreadPct > 0.25) {
    rawScore -= 10;
    warningsAr.push(`السبريد مرتفع نسبياً للسكالبينغ (${book.spreadPct.toFixed(2)}%)`);
    warningsEn.push(`Bid/Ask spread elevated for scalping (${book.spreadPct.toFixed(2)}%)`);
  }
  if (takerBuyPct < 48) {
    warningsAr.push(`سيولة الشراء الفعلي ضعيفة (${takerBuyPct.toFixed(1)}% Taker Buy)`);
    warningsEn.push(`Weak taker buy ratio (${takerBuyPct.toFixed(1)}%)`);
  }

  const score = Math.max(0, Math.min(100, rawScore));

  let stage: IgnitionStage = 'neutral';
  let stageAr = 'مراقبة عادية';
  let stageEn = 'Neutral Watch';

  const earlyTriggerPresent =
    scalpingExplosion.phase === 'ignition_starting' ||
    (scalpingExplosion.phase === 'exploding_now' && notOverextended) ||
    (healthyVolSurge && earlyOrderFlowBuy && scalpInd.macd.improving) ||
    (tradesAccelerating &&
      earlyOrderFlowBuy &&
      scalpInd.lastClose > scalpInd.vwap);

  if (!notOverextended) {
    stage = 'late_chasing';
    stageAr = 'متأخر / تشبع — تجنب المطاردة';
    stageEn = 'Late / Overextended — Avoid Chasing';
  } else if (
    !falseBreakRisk &&
    score >= 64 &&
    alignedStrategiesCount >= 4 &&
    earlyTriggerPresent
  ) {
    stage = 'ignition_entry';
    stageAr = 'بداية الانفجار — توافق دخول سكالبينغ';
    stageEn = 'Ignition Entry — Strategies Aligned';
  } else if (
    !falseBreakRisk &&
    score >= 50 &&
    compressedPriorBase &&
    alignedStrategiesCount >= 3
  ) {
    stage = 'pre_ignition';
    stageAr = 'ما قبل الانفجار — تجميع وجاهزية';
    stageEn = 'Pre-Ignition — Coiled & Ready';
  } else if (scalpingExplosion.phase === 'exploding_now') {
    stage = 'mid_explosion';
    stageAr = 'انفجار نشط جارٍ';
    stageEn = 'Active Expansion In Progress';
  }

  const reasonsAr: string[] = [];
  const reasonsEn: string[] = [];

  reasonsAr.push(
    `توافق ${alignedStrategiesCount} من أصل 8 استراتيجيات مسبقاً`
  );
  reasonsEn.push(
    `${alignedStrategiesCount}/8 strategies aligned ahead of move`
  );

  if (earlyOrderFlowBuy) {
    reasonsAr.push(
      `سيطرة شرائية حقيقية ${takerBuyPct.toFixed(1)}% Taker Buy`
    );
    reasonsEn.push(`Real buyer flow ${takerBuyPct.toFixed(1)}% Taker Buy`);
  }
  if (tradesAccelerating) {
    reasonsAr.push(`تسارع عدد الصفقات ${tradesSurgeRatio.toFixed(2)}x`);
    reasonsEn.push(`Trade count surge ${tradesSurgeRatio.toFixed(2)}x`);
  }
  if (compressedPriorBase) {
    reasonsAr.push(
      `انضغاط بولينجر المسبق (P${Math.round(Math.min(earlyDetection.bbWidthPercentile, scalpInd.bollinger.widthPercentile))})`
    );
    reasonsEn.push(
      `Prior Bollinger compression (P${Math.round(Math.min(earlyDetection.bbWidthPercentile, scalpInd.bollinger.widthPercentile))})`
    );
  }

  const prox = computeEntryProximity(livePrice, entryPrice);
  const atrFallback = Math.max(primaryInd.atr || livePrice * 0.015, livePrice * 0.004);
  const ladder = computeSignalLadderState(
    livePrice,
    input.referenceLevels ?? {
      entryPrice,
      watchZoneLow: entryPrice - atrFallback * 0.35,
      watchZoneHigh: entryPrice + atrFallback * 0.25,
      stopLoss: entryPrice - atrFallback * 1.4,
      tp1: entryPrice + atrFallback * 1.4,
      tp2: entryPrice + atrFallback * 2.4,
      tp3: entryPrice + atrFallback * 3.8,
    }
  );

  return {
    score,
    stage,
    stageAr,
    stageEn,
    alignedStrategiesCount,
    totalStrategies: strategyVotes.length,
    strategyVotes,
    takerBuyPct: Number(takerBuyPct.toFixed(1)),
    prevTakerBuyPct: Number(prevTakerBuyPct.toFixed(1)),
    tradesSurgeRatio: Number(tradesSurgeRatio.toFixed(2)),
    spreadPct: book ? Number(book.spreadPct.toFixed(3)) : null,
    orderbookBuyPct: book ? Number(book.orderbookBuyPct.toFixed(1)) : null,
    bestBid: book?.bestBid,
    bestAsk: book?.bestAsk,
    bbCompressionPct: Math.round(
      Math.min(
        earlyDetection.bbWidthPercentile,
        scalpInd.bollinger.widthPercentile
      )
    ),
    ...prox,
    ...ladder,
    reasonsAr,
    reasonsEn,
    warningsAr,
    warningsEn,
  };
}

export interface PumpCandidateInput {
  candles: Candle[];
  ind: IndicatorSnapshot;
  confirmInd: IndicatorSnapshot;
  timeframe: Timeframe;
  preBreakout: StrategyEvaluation;
  earlyDetection: EarlyDetectionResult;
  priceChange24hPct: number;
  takerBuyPct: number;
  tradesSurgeRatio: number;
}

/**
 * Technical Pre-Pump Detector ("مرشحو البامب والانفجار المحتمل")
 * Spots compressed volatility + quiet volume & taker-buy accumulation right under resistance,
 * while penalizing already overextended coins so candidates appear BEFORE major moves.
 */
export function evaluatePumpCandidate(
  input: PumpCandidateInput
): PumpCandidateResult {
  const {
    candles,
    ind,
    confirmInd,
    timeframe,
    preBreakout,
    earlyDetection,
    priceChange24hPct,
    takerBuyPct,
    tradesSurgeRatio,
  } = input;

  const compressionPercentile = Math.round(
    Math.min(ind.bollinger.widthPercentile, earlyDetection.bbWidthPercentile)
  );
  const volAccRatio = Number(
    Math.max(ind.volumeRatio20, ind.volumeRatio50).toFixed(2)
  );

  const ceiling = Math.max(ind.resistance, ind.priorHigh * 0.995);
  const distToBreakoutPct =
    ind.lastClose > 0 && ceiling > 0
      ? Number((((ceiling - ind.lastClose) / ind.lastClose) * 100).toFixed(2))
      : 0;

  const last = candles[candles.length - 1];
  const prev5 = candles.slice(-6, -1);
  const priorTakerBuy = prev5.length
    ? prev5.reduce(
        (acc, c) => acc + (c.v > 0 && c.takerBuyVol ? (c.takerBuyVol / c.v) * 100 : 50),
        0
      ) / prev5.length
    : 50;

  const isTightSqueeze = compressionPercentile <= 28;
  const hasVolumeAccumulation =
    ind.volumeAccumulating || ind.volumeRatio50 >= 1.25 || ind.volumeRatio20 >= 1.45;
  const hasBuyerDominance = takerBuyPct >= 53 || (takerBuyPct > priorTakerBuy + 2 && takerBuyPct >= 50);
  const nearCeiling = distToBreakoutPct >= -0.8 && distToBreakoutPct <= 3.8;
  const momentumTurning =
    ind.macd.improving && ind.rsi >= 45 && ind.rsi <= 69 && ind.ema9SlopePct >= 0;
  const macroSupportive =
    confirmInd.ema9 >= confirmInd.ema21 * 0.995 || confirmInd.rsi >= 46;

  const emaStretchPct =
    ind.ema21 > 0 ? ((ind.lastClose - ind.ema21) / ind.ema21) * 100 : 0;
  const alreadyExtended =
    priceChange24hPct >= 14 || ind.rsi >= 75 || emaStretchPct >= 5.5;

  let raw = 0;
  const reasonsAr: string[] = [];
  const reasonsEn: string[] = [];
  const warningsAr: string[] = [];
  const warningsEn: string[] = [];

  if (isTightSqueeze) {
    raw += 24;
    reasonsAr.push(`انضغاط تقلب حاد في بولينجر (P${compressionPercentile}) قبل الانفجار`);
    reasonsEn.push(`Tight Bollinger compression (P${compressionPercentile}) pre-expansion`);
  } else if (compressionPercentile <= 45) {
    raw += 12;
  }

  if (hasVolumeAccumulation) {
    raw += 20;
    reasonsAr.push(`تراكم تدريجي في السيولة وحجم التداول (${volAccRatio.toFixed(2)}x)`);
    reasonsEn.push(`Volume accumulation buildup (${volAccRatio.toFixed(2)}x)`);
  }

  if (hasBuyerDominance) {
    raw += 18;
    reasonsAr.push(`سيولة شراء مباشر ${takerBuyPct.toFixed(1)}% Taker Buy`);
    reasonsEn.push(`Active buyer flow ${takerBuyPct.toFixed(1)}% Taker Buy`);
  }

  if (tradesSurgeRatio >= 1.35) {
    raw += 10;
    reasonsAr.push(`تسارع عدد الصفقات ${tradesSurgeRatio.toFixed(2)}x`);
    reasonsEn.push(`Trade count acceleration ${tradesSurgeRatio.toFixed(2)}x`);
  }

  if (nearCeiling) {
    raw += 14;
    reasonsAr.push(`السعر يتمركز أسفل المقاومة مباشرة (${distToBreakoutPct >= 0 ? '+' : ''}${distToBreakoutPct.toFixed(2)}%)`);
    reasonsEn.push(`Coiled near resistance ceiling (${distToBreakoutPct.toFixed(2)}%)`);
  }

  if (momentumTurning) {
    raw += 10;
    reasonsAr.push(`تحول إيجابي في MACD و RSI (${ind.rsi.toFixed(1)})`);
    reasonsEn.push(`Momentum shifting upward (RSI ${ind.rsi.toFixed(1)})`);
  }

  if (macroSupportive) {
    raw += 4;
  }

  if (preBreakout.score >= 70) {
    raw = Math.min(100, raw + 6);
  }

  if (alreadyExtended) {
    raw -= 28;
    warningsAr.push(
      `العملة تحركت بالفعل (+${priceChange24hPct.toFixed(1)}% / RSI ${ind.rsi.toFixed(0)}) — خطر مطاردة القمة`
    );
    warningsEn.push(
      `Already moved sharply (+${priceChange24hPct.toFixed(1)}% / RSI ${ind.rsi.toFixed(0)}) — avoid chasing`
    );
  }

  if (last && ind.upperWickRatio > 0.45) {
    raw -= 10;
    warningsAr.push('ظهور ذيل علوي طويل يشير إلى جني أرباح قريب المقاومة');
    warningsEn.push('Upper wick rejection near resistance');
  }

  if (!macroSupportive) {
    warningsAr.push('الاتجاه الأعلى لا يزال ضعيفاً — يحتاج تأكيد إغلاق');
    warningsEn.push('Higher timeframe remains cautious — wait candle close confirmation');
  }

  const score = Math.max(0, Math.min(100, Math.round(raw)));

  let stage: PumpCandidateStage = 'accumulation_coil';
  let stageAr = 'تجميع هادئ وتضييق';
  let stageEn = 'Accumulation Coil';

  if (alreadyExtended) {
    stage = 'already_pumped';
    stageAr = 'تحرك بالفعل — تجنب المطاردة';
    stageEn = 'Already Pumped — Extended';
  } else if (score >= 72 && isTightSqueeze && (hasVolumeAccumulation || tradesSurgeRatio >= 1.35)) {
    stage = 'imminent_pump_setup';
    stageAr = 'جاهز لانطلاقة قوية محتملة (Pre-Pump)';
    stageEn = 'Imminent Pre-Pump Coil';
  } else if (score >= 58 && (distToBreakoutPct <= 1.2 || tradesSurgeRatio >= 1.5)) {
    stage = 'early_surge';
    stageAr = 'بداية تدفق سيولة واختراق مبكر';
    stageEn = 'Early Surge Trigger';
  }

  return {
    score,
    stage,
    stageAr,
    stageEn,
    timeframe,
    compressionPercentile,
    volumeAccumulationRatio: volAccRatio,
    takerBuyPct: Number(takerBuyPct.toFixed(1)),
    tradesSurgeRatio: Number(tradesSurgeRatio.toFixed(2)),
    distanceToBreakoutPct: distToBreakoutPct,
    alreadyExtended,
    reasonsAr,
    reasonsEn,
    warningsAr,
    warningsEn,
  };
}

function buildHorizonEval(
  horizon: InvestmentHorizonId,
  candles: Candle[],
  dailyInd: IndicatorSnapshot,
  quoteVolume24h: number
): InvestmentHorizonEval {
  const windowDays = horizon === '1m' ? 30 : horizon === '2m' ? 60 : Math.min(365, candles.length);
  const slice = candles.slice(-Math.min(candles.length, windowDays));
  const firstClose = slice[0]?.c || dailyInd.lastClose;
  const lastClose = dailyInd.lastClose;

  const periodReturnPct =
    firstClose > 0 ? Number((((lastClose - firstClose) / firstClose) * 100).toFixed(2)) : 0;
  const periodHigh = slice.length ? Math.max(...slice.map((c) => c.h)) : lastClose;
  const periodLow = slice.length ? Math.min(...slice.map((c) => c.l)) : lastClose;
  const drawdownFromHighPct =
    periodHigh > 0 ? Number((((lastClose - periodHigh) / periodHigh) * 100).toFixed(2)) : 0;

  // Daily ATR % stability (lower & steady ATR% is healthier for positional/investment horizons)
  const atrPct = dailyInd.atrPct;
  const volatilityStability = Math.max(
    0,
    Math.min(100, Math.round(100 - Math.max(0, atrPct - 2.2) * 11))
  );

  // Recent vs earlier volume ratio across horizon
  const halfIdx = Math.floor(slice.length / 2);
  const earlyAvgVol = halfIdx > 0
    ? slice.slice(0, halfIdx).reduce((s, c) => s + c.v, 0) / halfIdx
    : 1;
  const recentAvgVol = slice.length - halfIdx > 0
    ? slice.slice(halfIdx).reduce((s, c) => s + c.v, 0) / (slice.length - halfIdx)
    : 1;
  const horizonVolTrend = earlyAvgVol > 0 ? recentAvgVol / earlyAvgVol : 1;

  const reasonsAr: string[] = [];
  const reasonsEn: string[] = [];
  const risksAr: string[] = [];
  const risksEn: string[] = [];

  let score = 0;
  let emaStructureAligned = false;

  if (horizon === '1m') {
    emaStructureAligned =
      dailyInd.ema9 > dailyInd.ema21 &&
      dailyInd.ema21 >= dailyInd.ema50 * 0.99 &&
      lastClose >= dailyInd.ema21 * 0.985;

    if (emaStructureAligned) {
      score += 30;
      reasonsAr.push('ترتيب صاعد لمتوسطات 1D (EMA9 > EMA21 > EMA50)');
      reasonsEn.push('Bullish 1D EMA alignment (EMA9 > EMA21 > EMA50)');
    } else if (lastClose > dailyInd.ema21) {
      score += 15;
    }

    if (dailyInd.rsi >= 46 && dailyInd.rsi <= 67) {
      score += 20;
      reasonsAr.push(`RSI يومي متوازن للنمو (${dailyInd.rsi.toFixed(1)})`);
      reasonsEn.push(`Healthy Daily RSI growth band (${dailyInd.rsi.toFixed(1)})`);
    } else if (dailyInd.rsi > 74) {
      score -= 12;
      risksAr.push(`تشبع شرائي يومي (RSI ${dailyInd.rsi.toFixed(1)}) قد يسبب تهدئة`);
      risksEn.push(`Daily RSI overheated (${dailyInd.rsi.toFixed(1)})`);
    }

    if (periodReturnPct > 0 && periodReturnPct <= 45) {
      score += 18;
      reasonsAr.push(`أداء 30 يوم إيجابي ومتزن (+${periodReturnPct.toFixed(1)}%)`);
      reasonsEn.push(`Constructive 30D return (+${periodReturnPct.toFixed(1)}%)`);
    } else if (periodReturnPct > 70) {
      score += 5;
      risksAr.push(`ارتفاع كبير خلال شهر (+${periodReturnPct.toFixed(1)}%) — يُفضل انتظار تراجع لمنطقة التجميع`);
      risksEn.push(`Strong 30D rally (+${periodReturnPct.toFixed(1)}%) — wait pullback near EMA21`);
    } else if (periodReturnPct < -20) {
      risksAr.push(`زخم 30 يوم سلبي (${periodReturnPct.toFixed(1)}%)`);
      risksEn.push(`Negative 30D momentum (${periodReturnPct.toFixed(1)}%)`);
    }

    if (horizonVolTrend >= 1.1) {
      score += 14;
      reasonsAr.push(`تحسن السيولة اليومية مقارنة ببداية الشهر (${horizonVolTrend.toFixed(2)}x)`);
      reasonsEn.push(`Rising 30D volume participation (${horizonVolTrend.toFixed(2)}x)`);
    }
    if (dailyInd.macd.improving) {
      score += 10;
    }
  } else if (horizon === '2m') {
    const segLen = Math.max(5, Math.floor(slice.length / 3));
    const low1 = Math.min(...slice.slice(0, segLen).map((c) => c.l));
    const low2 = Math.min(...slice.slice(segLen, segLen * 2).map((c) => c.l));
    const low3 = Math.min(...slice.slice(segLen * 2).map((c) => c.l));
    const higherLows = low2 >= low1 * 0.985 && low3 >= low2 * 0.99;

    emaStructureAligned =
      dailyInd.ema21 > dailyInd.ema50 &&
      lastClose >= dailyInd.ema50 * 0.98;

    if (emaStructureAligned) {
      score += 28;
      reasonsAr.push('اتجاه متوسط المدى متماسك فوق EMA 50 اليومي');
      reasonsEn.push('Healthy 2M medium-term trend above Daily EMA50');
    }
    if (higherLows) {
      score += 22;
      reasonsAr.push('تشكيل قيعان صاعدة متتالية على مدار 60 يوماً');
      reasonsEn.push('Consistent higher lows across 60-day structure');
    }
    if (drawdownFromHighPct >= -22 && drawdownFromHighPct <= -3) {
      score += 18;
      reasonsAr.push(`تمركز مريح أسفل قمة الشهرين (${drawdownFromHighPct.toFixed(1)}%)`);
      reasonsEn.push(`Constructive consolidation below 60D peak (${drawdownFromHighPct.toFixed(1)}%)`);
    } else if (drawdownFromHighPct < -42) {
      risksAr.push(`تراجع حاد عن قمة الشهرين (${drawdownFromHighPct.toFixed(1)}%)`);
      risksEn.push(`Steep drawdown from 60D peak (${drawdownFromHighPct.toFixed(1)}%)`);
    }
    if (horizonVolTrend >= 1.05 && dailyInd.rsi >= 42 && dailyInd.rsi <= 68) {
      score += 16;
      reasonsAr.push('تراكم متزن في الحجم بدون تذبذب مفرط');
      reasonsEn.push('Balanced 60D accumulation with controlled RSI');
    }
    if (volatilityStability >= 55) {
      score += 10;
    }
  } else {
    // 1Y Macro Accumulation / Long-term Horizon
    const hasEma200 = Number.isFinite(dailyInd.ema200) && dailyInd.ema200 > 0;
    const aboveEma200 = hasEma200 && lastClose > dailyInd.ema200;
    const baseRecovery =
      hasEma200 &&
      lastClose >= dailyInd.ema200 * 0.92 &&
      dailyInd.ema21 > dailyInd.ema50;

    emaStructureAligned = aboveEma200 || baseRecovery;

    if (aboveEma200) {
      score += 28;
      reasonsAr.push('السعر يتداول أعلى متوسط 200 يوم الاستراتيجي (EMA 200)');
      reasonsEn.push('Trading above strategic Daily EMA 200 macro trend');
    } else if (baseRecovery) {
      score += 18;
      reasonsAr.push('بداية اختراق واستعادة قاعدة EMA 200 السنوية');
      reasonsEn.push('Reclaiming / testing Daily EMA 200 macro base');
    } else if (candles.length < 180) {
      score += 10;
      risksAr.push(`إدراج حديث نسبياً على Binance (${candles.length} يوم بيانات فقط)`);
      risksEn.push(`Shorter listing history (${candles.length} daily bars)`);
    } else {
      risksAr.push('لا يزال أسفل متوسط 200 يوم على الفاصل اليومي');
      risksEn.push('Remains below Daily EMA 200 macro resistance');
    }

    // Liquidity depth matters enormously for 1-year holding
    if (quoteVolume24h >= 25_000_000) {
      score += 22;
      reasonsAr.push('سيولة سوقية عميقة ومستقرة للمدى الطويل');
      reasonsEn.push('Deep institutional spot liquidity ($25M+ daily)');
    } else if (quoteVolume24h >= 5_000_000) {
      score += 14;
      reasonsAr.push('سيولة جيدة تدعم الاحتفاظ متوسط وطويل المدى');
      reasonsEn.push('Solid daily spot liquidity ($5M+)');
    } else {
      score -= 10;
      risksAr.push('سيولة منخفضة نسبياً تزيد مخاطر التقلب طويل الأمد');
      risksEn.push('Modest daily liquidity increases long-horizon volatility risk');
    }

    // Healthy 1Y positioning (above 1Y bottom & not parabolic blowoff)
    const fromLowPct = periodLow > 0 ? ((lastClose - periodLow) / periodLow) * 100 : 0;
    if (drawdownFromHighPct >= -55 && drawdownFromHighPct <= -10 && fromLowPct >= 15) {
      score += 20;
      reasonsAr.push(`منطقة قيمة متوازنة ضمن النطاق السنوي (${drawdownFromHighPct.toFixed(1)}% من القمة)`);
      reasonsEn.push(`Balanced macro value zone (${drawdownFromHighPct.toFixed(1)}% off 1Y high)`);
    } else if (drawdownFromHighPct > -10 && periodReturnPct >= 15) {
      score += 16;
      reasonsAr.push('زخم سنوي قيادي قرب القمم السنوية');
      reasonsEn.push('Macro leader holding near annual highs');
    } else if (drawdownFromHighPct < -75) {
      risksAr.push(`انخفاض عميق (${drawdownFromHighPct.toFixed(1)}%) من القمة السنوية — يحتاج تأكيد قاع`);
      risksEn.push(`Deep drawdown (${drawdownFromHighPct.toFixed(1)}% off 1Y high)`);
    }

    if (horizonVolTrend >= 1.0 && volatilityStability >= 50) {
      score += 16;
      reasonsAr.push('استقرار نسبي في التذبذب اليومي وتدفق مستمر');
      reasonsEn.push('Controlled daily volatility & steady accumulation flow');
    }
    if (dailyInd.ema50 > (hasEma200 ? dailyInd.ema200 : dailyInd.ema50 * 0.99)) {
      score += 10;
    }
  }

  // Common liquidity bonus/penalty
  if (horizon !== '1y') {
    if (quoteVolume24h >= 10_000_000) score += 8;
    else if (quoteVolume24h < 2_000_000) {
      score -= 10;
      risksAr.push('حجم تداول يومي محدود نسبياً');
      risksEn.push('Limited daily liquidity');
    }
  }

  if (atrPct > 8.0) {
    score -= 12;
    risksAr.push(`تذبذب يومي مرتفع (ATR ${atrPct.toFixed(1)}%)`);
    risksEn.push(`High daily volatility (ATR ${atrPct.toFixed(1)}%)`);
  }

  const finalScore = Math.max(0, Math.min(100, Math.round(score)));

  let suitabilityAr = 'مراقبة محايدة';
  let suitabilityEn = 'Neutral Monitor';
  if (finalScore >= 75) {
    suitabilityAr = 'مناسب جداً للمراقبة الاستثمارية';
    suitabilityEn = 'Strong Accumulation Candidate';
  } else if (finalScore >= 58) {
    suitabilityAr = 'مناسب للتجميع المتدرج';
    suitabilityEn = 'Gradual DCA Watchlist';
  } else if (finalScore < 40) {
    suitabilityAr = 'ضعيف / عالي المخاطر لهذا الأفق';
    suitabilityEn = 'Weak / Elevated Risk';
  }

  const atrSafe = Math.max(dailyInd.atr || lastClose * 0.03, lastClose * 0.015);
  const multTarget = horizon === '1m' ? 3.5 : horizon === '2m' ? 6.0 : 12.0;
  const multStop = horizon === '1m' ? 2.0 : horizon === '2m' ? 3.0 : 4.5;

  const anchorSupport =
    horizon === '1y' && Number.isFinite(dailyInd.ema200) && dailyInd.ema200 > 0
      ? Math.min(lastClose, (dailyInd.ema50 + dailyInd.ema200) / 2)
      : Math.min(lastClose, dailyInd.ema21 || lastClose);

  const accumulationZonePrice = Math.max(
    periodLow,
    Math.min(lastClose, anchorSupport)
  );
  const horizonRefTarget = lastClose + atrSafe * multTarget;
  const horizonStopRef = Math.max(
    periodLow * 0.96,
    lastClose - atrSafe * multStop
  );

  return {
    horizon,
    score: finalScore,
    suitabilityAr,
    suitabilityEn,
    emaStructureAligned,
    periodReturnPct,
    drawdownFromHighPct,
    volatilityStability,
    accumulationZonePrice,
    horizonRefTarget,
    horizonStopRef,
    reasonsAr: reasonsAr.slice(0, 3),
    reasonsEn: reasonsEn.slice(0, 3),
    risksAr: risksAr.slice(0, 2),
    risksEn: risksEn.slice(0, 2),
  };
}

/**
 * Multi-Horizon Investment Readiness Engine (1 Month, 2 Months, 1 Year)
 * Uses real closed Daily (1D) Binance Spot Klines (up to 365 days) + Liquidity Depth.
 * Analytical & educational monitoring only — never guarantees returns.
 */
export function evaluateInvestmentOutlook(
  dailyCandles: Candle[],
  dailyInd: IndicatorSnapshot,
  quoteVolume24h: number
): InvestmentOutlookResult {
  const h1m = buildHorizonEval('1m', dailyCandles, dailyInd, quoteVolume24h);
  const h2m = buildHorizonEval('2m', dailyCandles, dailyInd, quoteVolume24h);
  const h1y = buildHorizonEval('1y', dailyCandles, dailyInd, quoteVolume24h);

  const horizons: Record<InvestmentHorizonId, InvestmentHorizonEval> = {
    '1m': h1m,
    '2m': h2m,
    '1y': h1y,
  };

  let bestHorizon: InvestmentHorizonId = '1m';
  if (h2m.score > horizons[bestHorizon].score) bestHorizon = '2m';
  if (h1y.score > horizons[bestHorizon].score) bestHorizon = '1y';

  const overallInvestScore = Math.round((h1m.score + h2m.score + h1y.score) / 3);

  let liquidityTierAr = 'سيولة متوسطة';
  let liquidityTierEn = 'Moderate Liquidity';
  if (quoteVolume24h >= 25_000_000) {
    liquidityTierAr = 'سيولة مؤسساتية عالية ($25M+)';
    liquidityTierEn = 'Deep Institutional Liquidity ($25M+)';
  } else if (quoteVolume24h >= 5_000_000) {
    liquidityTierAr = 'سيولة قوية ($5M+)';
    liquidityTierEn = 'Strong Liquidity ($5M+)';
  } else if (quoteVolume24h < 2_000_000) {
    liquidityTierAr = 'سيولة محدودة (< $2M)';
    liquidityTierEn = 'Thin Liquidity (< $2M)';
  }

  return {
    bestHorizon,
    overallInvestScore,
    liquidityTierAr,
    liquidityTierEn,
    dailyBarsAnalyzed: dailyCandles.length,
    horizons,
  };
}



