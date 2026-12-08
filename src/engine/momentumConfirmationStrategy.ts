import type { Timeframe } from './types.ts';

export interface MomentumConfirmationInput {
  timeframe: Timeframe;
  candleClosed: boolean;
  rsi: number;
  previousRsi: number;
  bollingerMid: number;
  bollingerUpper: number;
  bollingerWidth: number;
  bollingerAverageWidth: number;
  macdLine: number;
  macdSignal: number;
  macdHistogram: number;
  previousMacdHistogram: number;
  volumeRatio20: number;
  close: number;
  ema21: number;
  ema21SlopePct: number;
  bullishCandle: boolean;
}

export interface MomentumConfirmationCondition {
  key: string;
  labelAr: string;
  labelEn: string;
  met: boolean;
  points: number;
  maxPoints: number;
  detail?: string;
}

export type MomentumConfirmationPhase =
  | 'confirmed_breakout'
  | 'strong_bullish'
  | 'building_momentum'
  | 'watch'
  | 'weak'
  | 'insufficient_data';

export interface MomentumConfirmationResult {
  strategyId: 'momentumConfirmation';
  timeframe: Timeframe;
  score: number;
  phase: MomentumConfirmationPhase;
  phaseAr: string;
  phaseEn: string;
  conditions: MomentumConfirmationCondition[];
  metConditions: MomentumConfirmationCondition[];
  unmetConditions: MomentumConfirmationCondition[];
  reasonsAr: string[];
  reasonsEn: string[];
  warningsAr: string[];
  warningsEn: string[];
  candleClosed: boolean;
  researchOnly: true;
}

const finite = (value: number): boolean => Number.isFinite(value);

function emptyResult(timeframe: Timeframe, candleClosed: boolean): MomentumConfirmationResult {
  return {
    strategyId: 'momentumConfirmation',
    timeframe,
    score: 0,
    phase: 'insufficient_data',
    phaseAr: 'بيانات غير كافية أو شمعة غير مغلقة',
    phaseEn: 'Insufficient data or candle not closed',
    conditions: [],
    metConditions: [],
    unmetConditions: [],
    reasonsAr: [],
    reasonsEn: [],
    warningsAr: ['لا تُقيّم الاستراتيجية الشمعة المفتوحة؛ انتظر إغلاقها واكتمال البيانات.'],
    warningsEn: ['The strategy does not evaluate an open candle; wait for a closed candle and complete data.'],
    candleClosed,
    researchOnly: true,
  };
}

/**
 * Standalone research strategy combining RSI, Bollinger Bands, MACD,
 * relative volume and EMA21 trend context. It deliberately accepts an
 * explicit candleClosed flag so callers cannot score an unfinished bar.
 *
 * This module is not wired into the production scanner, alerts or paper
 * portfolio. It is a research candidate for Strategy Intelligence Center.
 */
export function evaluateMomentumConfirmation(
  input: MomentumConfirmationInput
): MomentumConfirmationResult {
  const values = [
    input.rsi,
    input.previousRsi,
    input.bollingerMid,
    input.bollingerUpper,
    input.bollingerWidth,
    input.bollingerAverageWidth,
    input.macdLine,
    input.macdSignal,
    input.macdHistogram,
    input.previousMacdHistogram,
    input.volumeRatio20,
    input.close,
    input.ema21,
    input.ema21SlopePct,
  ];
  if (!input.candleClosed || values.some((value) => !finite(value)) ||
      input.close <= 0 || input.ema21 <= 0 || input.bollingerMid <= 0 ||
      input.bollingerUpper <= 0 || input.bollingerAverageWidth < 0 ||
      input.volumeRatio20 < 0) {
    return emptyResult(input.timeframe, input.candleClosed);
  }

  const macdBullish = input.macdLine > input.macdSignal;
  const histogramPositive = input.macdHistogram > 0;
  const histogramImproving = input.macdHistogram > input.previousMacdHistogram;
  const aboveMiddleBand = input.close > input.bollingerMid;
  const upperBandBreakout = input.close > input.bollingerUpper;
  const volumeConfirmed = input.volumeRatio20 >= 1.25;
  const highVolume = input.volumeRatio20 >= 1.75;
  const rsiRising = input.rsi > input.previousRsi;
  const trendConfirmed = input.close > input.ema21 && input.ema21SlopePct > 0;

  const conditions: MomentumConfirmationCondition[] = [
    {
      key: 'rsi_above_50_rising',
      labelAr: 'RSI فوق 50 ويتجه صعوداً',
      labelEn: 'RSI above 50 and rising',
      met: input.rsi > 50 && rsiRising,
      points: 10,
      maxPoints: 10,
      detail: `RSI ${input.rsi.toFixed(1)}`,
    },
    {
      key: 'rsi_strength_60',
      labelAr: 'RSI يؤكد قوة الزخم فوق 60',
      labelEn: 'RSI confirms stronger momentum above 60',
      met: input.rsi >= 60 && rsiRising,
      points: 10,
      maxPoints: 10,
    },
    {
      key: 'macd_bullish_cross',
      labelAr: 'خط MACD فوق خط الإشارة',
      labelEn: 'MACD line above signal line',
      met: macdBullish,
      points: 10,
      maxPoints: 10,
    },
    {
      key: 'macd_histogram_positive',
      labelAr: 'أعمدة MACD موجبة',
      labelEn: 'MACD histogram is positive',
      met: histogramPositive,
      points: 5,
      maxPoints: 5,
    },
    {
      key: 'macd_histogram_improving',
      labelAr: 'أعمدة MACD تتحسن مقارنة بالشمعة السابقة',
      labelEn: 'MACD histogram is improving versus prior candle',
      met: histogramImproving,
      points: 5,
      maxPoints: 5,
    },
    {
      key: 'bollinger_above_mid',
      labelAr: 'إغلاق السعر فوق خط بولينجر الأوسط',
      labelEn: 'Close above Bollinger middle band',
      met: aboveMiddleBand,
      points: 10,
      maxPoints: 10,
    },
    {
      key: 'bollinger_upper_breakout',
      labelAr: 'إغلاق السعر فوق الحد العلوي لبولينجر',
      labelEn: 'Close above upper Bollinger Band',
      met: upperBandBreakout,
      points: 10,
      maxPoints: 10,
    },
    {
      key: 'bollinger_width_expanded',
      labelAr: 'عرض بولينجر أعلى من متوسطه التاريخي',
      labelEn: 'Bollinger width above its historical average',
      met: input.bollingerWidth > input.bollingerAverageWidth,
      points: 5,
      maxPoints: 5,
    },
    {
      key: 'relative_volume',
      labelAr: 'حجم التداول أعلى من متوسط 20 شمعة بـ 1.25 مرة',
      labelEn: 'Volume at least 1.25x its 20-candle average',
      met: volumeConfirmed,
      points: 15,
      maxPoints: 15,
      detail: `${input.volumeRatio20.toFixed(2)}x`,
    },
    {
      key: 'high_relative_volume',
      labelAr: 'تأكيد إضافي من حجم تداول مرتفع (1.75x)',
      labelEn: 'Additional confirmation from high relative volume (1.75x)',
      met: highVolume,
      points: 5,
      maxPoints: 5,
    },
    {
      key: 'ema21_trend',
      labelAr: 'السعر فوق EMA21 وميل المتوسط موجب',
      labelEn: 'Price above EMA21 with positive EMA slope',
      met: trendConfirmed,
      points: 10,
      maxPoints: 10,
    },
    {
      key: 'bullish_closed_candle',
      labelAr: 'شمعة مغلقة صاعدة',
      labelEn: 'Closed bullish candle',
      met: input.bullishCandle,
      points: 5,
      maxPoints: 5,
    },
  ];

  const metConditions = conditions.filter((condition) => condition.met);
  const unmetConditions = conditions.filter((condition) => !condition.met);
  const score = Math.min(
    100,
    metConditions.reduce((total, condition) => total + condition.points, 0)
  );

  const warningsAr: string[] = [];
  const warningsEn: string[] = [];
  if (input.rsi >= 75) {
    warningsAr.push('RSI مرتفع؛ احتمال امتداد الحركة أو حدوث تصحيح.');
    warningsEn.push('RSI is elevated; price may be extended or vulnerable to a pullback.');
  }
  if (input.close > input.bollingerUpper * 1.03) {
    warningsAr.push('السعر بعيد عن الحد العلوي لبولينجر؛ تجنب مطاردة حركة ممتدة.');
    warningsEn.push('Price is more than 3% above the upper band; avoid chasing an extended move.');
  }
  if (input.volumeRatio20 < 1) {
    warningsAr.push('حجم التداول دون متوسط 20 شمعة.');
    warningsEn.push('Volume is below its 20-candle average.');
  }
  if (!macdBullish) {
    warningsAr.push('MACD لا يؤكد الاتجاه الصاعد حالياً.');
    warningsEn.push('MACD does not currently confirm bullish direction.');
  }

  let phase: MomentumConfirmationPhase = 'weak';
  let phaseAr = 'توافق صعودي ضعيف';
  let phaseEn = 'Weak bullish confluence';

  if (
    score >= 80 &&
    upperBandBreakout &&
    macdBullish &&
    histogramPositive &&
    input.rsi > 50 &&
    input.volumeRatio20 >= 1.5
  ) {
    phase = 'confirmed_breakout';
    phaseAr = 'اختراق صاعد مؤكد مبدئياً';
    phaseEn = 'Provisional confirmed bullish breakout';
  } else if (
    score >= 75 &&
    aboveMiddleBand &&
    macdBullish &&
    input.rsi > 50 &&
    volumeConfirmed
  ) {
    phase = 'strong_bullish';
    phaseAr = 'توافق زخم صاعد قوي';
    phaseEn = 'Strong bullish momentum confluence';
  } else if (score >= 60) {
    phase = 'building_momentum';
    phaseAr = 'الزخم الصاعد قيد البناء';
    phaseEn = 'Bullish momentum building';
  } else if (score >= 40) {
    phase = 'watch';
    phaseAr = 'مراقبة وانتظار التأكيد';
    phaseEn = 'Watch and wait for confirmation';
  }

  return {
    strategyId: 'momentumConfirmation',
    timeframe: input.timeframe,
    score,
    phase,
    phaseAr,
    phaseEn,
    conditions,
    metConditions,
    unmetConditions,
    reasonsAr: metConditions.map((condition) => condition.labelAr),
    reasonsEn: metConditions.map((condition) => condition.labelEn),
    warningsAr,
    warningsEn,
    candleClosed: true,
    researchOnly: true,
  };
}
