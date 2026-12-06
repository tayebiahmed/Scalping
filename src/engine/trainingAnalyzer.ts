import { wilsonConfidenceInterval } from './calibration.ts';
import {
  MIN_TRAINING_SAMPLE_SIZE,
  TRAINING_DISCLAIMER_AR,
  TRAINING_DISCLAIMER_EN,
  type DegradationAlert,
  type EquityCurvePoint,
  type FeatureComparisonMetric,
  type HeatmapCell,
  type LossCauseStat,
  type LossConditionCorrelation,
  type PnlHistogramBucket,
  type RecommendationOosMetrics,
  type StrategyHealthVerdict,
  type TrainingEnvironment,
  type TrainingLossCause,
  type TrainingLossDiagnosis,
  type TrainingMetricsBucket,
  type TrainingOverviewSummary,
  type TrainingRecord,
  type TrainingSource,
} from './trainingTypes.ts';

const SOURCE_LABELS: Record<TrainingSource, { ar: string; en: string }> = {
  pump: { ar: 'بامب / ما قبل الصعود', en: 'Pump / Pre-Pump' },
  scalping_auto: { ar: 'سكالبينغ تلقائي', en: 'Auto Scalping' },
  scalping_pinned: { ar: 'سكالبينغ العملة المثبتة', en: 'Pinned Scalp' },
  telegram_signal: { ar: 'إشارات تيليجرام', en: 'Telegram Signals' },
  pre_explosion: { ar: 'رادار ما قبل الانفجار', en: 'Pre-Explosion Radar' },
  whale_wall: { ar: 'جدران الحيتان و CVD', en: 'Whale Walls & CVD' },
  manual: { ar: 'تداول يدوي', en: 'Manual Entries' },
  paper: { ar: 'محفظة Paper', en: 'Paper Portfolio' },
  live_testnet: { ar: 'Binance Testnet', en: 'Binance Testnet' },
  live_real: { ar: 'Binance الحقيقي (Real)', en: 'Binance Live Real' },
};

const EXIT_REASON_LABELS: Record<string, { ar: string; en: string }> = {
  target: { ar: 'تحقيق الهدف (TP)', en: 'Target Hit (TP)' },
  stop_loss: { ar: 'ضرب وقف الخسارة (SL)', en: 'Stop-Loss Hit' },
  stagnant: { ar: 'خروج راكد / انتهاء الوقت', en: 'Stagnant / Timed Out' },
  reversal: { ar: 'انعكاس الاتجاه', en: 'Trend Reversal' },
  manual: { ar: 'إغلاق يدوي', en: 'Manual Close' },
};

const BTC_REGIME_LABELS: Record<string, { ar: string; en: string }> = {
  bullish: { ar: 'BTC صاعد (داعم)', en: 'BTC Bullish' },
  neutral: { ar: 'BTC متوازن / عرضي', en: 'BTC Neutral' },
  caution: { ar: 'BTC حذر / متذبذب', en: 'BTC Caution' },
  bearish: { ar: 'BTC هابط (ضغط)', en: 'BTC Bearish' },
  unknown: { ar: 'غير مسجل', en: 'Unknown' },
};

const LOSS_CAUSE_META: Record<
  TrainingLossCause,
  { ar: string; en: string }
> = {
  late_entry: { ar: 'دخول متأخر بعد امتداد السعر', en: 'Late / Chasing Entry' },
  tight_stop: { ar: 'وقف خسارة ضيق مقارنة بالتذبذب', en: 'Tight Stop-Loss / Whipsaw' },
  false_breakout: { ar: 'اختراق كاذب وعودة أسفل المقاومة', en: 'False Breakout' },
  weak_liquidity: { ar: 'سيولة ضعيفة أو Spread مرتفع', en: 'Weak Liquidity / Wide Spread' },
  btc_reversal: { ar: 'انعكاس سلبي في البيتكوين BTC', en: 'BTC Reversal Drag' },
  stagnant: { ar: 'صفقة راكدة دون زخم متابعة', en: 'Stagnant Momentum' },
};

function round2(n: number): number {
  return Number(n.toFixed(2));
}

function median(values: number[]): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  if (sorted.length % 2 === 0) {
    return round2((sorted[mid - 1] + sorted[mid]) / 2);
  }
  return round2(sorted[mid]);
}

function mean(values: number[]): number | null {
  if (values.length === 0) return null;
  return round2(values.reduce((acc, v) => acc + v, 0) / values.length);
}

/**
 * Strictly separates live_real from testnet / paper / signal_tracking.
 * Never merges testnet or paper executions into live_real analysis.
 */
export function filterRecordsByEnvironment(
  records: TrainingRecord[],
  environment: TrainingEnvironment | 'all_isolated'
): TrainingRecord[] {
  if (environment === 'live_real') {
    return records.filter((r) => r.environment === 'live_real');
  }
  if (environment === 'live_testnet') {
    return records.filter((r) => r.environment === 'live_testnet');
  }
  if (environment === 'paper') {
    return records.filter((r) => r.environment === 'paper');
  }
  if (environment === 'signal_tracking') {
    return records.filter((r) => r.environment === 'signal_tracking');
  }
  return records;
}

export function computeMetricsBucket(params: {
  key: string;
  labelAr: string;
  labelEn: string;
  records: TrainingRecord[];
  environment?: TrainingEnvironment;
  minSampleSize?: number;
}): TrainingMetricsBucket {
  const minSample = params.minSampleSize ?? MIN_TRAINING_SAMPLE_SIZE;
  const list = [...params.records].sort((a, b) => a.exitTime - b.exitTime);
  const count = list.length;
  const wins = list.filter((r) => r.netPnlPct > 0);
  const losses = list.filter((r) => r.netPnlPct <= 0);
  const winsCount = wins.length;
  const lossesCount = losses.length;
  const sufficientSample = count >= minSample;

  if (count === 0) {
    return {
      key: params.key,
      labelAr: params.labelAr,
      labelEn: params.labelEn,
      environment: params.environment,
      count: 0,
      winsCount: 0,
      lossesCount: 0,
      winRatePct: null,
      ciLow95Pct: null,
      ciHigh95Pct: null,
      avgWinPct: null,
      avgLossPct: null,
      profitFactor: null,
      expectancyPct: null,
      maxDrawdownPct: null,
      avgDurationMs: null,
      targetHitRatePct: null,
      netPnlPct: 0,
      netPnlUsd: null,
      sufficientSample: false,
      insufficientLabelAr: 'غير كافٍ للحكم (0 صفقات)',
      insufficientLabelEn: 'Insufficient data (0 trades)',
    };
  }

  const winRatePct = round2((winsCount / count) * 100);
  const ci = wilsonConfidenceInterval(winsCount, count);
  const grossWinPct = wins.reduce((s, r) => s + r.netPnlPct, 0);
  const grossLossAbsPct = Math.abs(losses.reduce((s, r) => s + r.netPnlPct, 0));
  const avgWinPct = winsCount > 0 ? round2(grossWinPct / winsCount) : 0;
  const avgLossPct = lossesCount > 0 ? round2(-grossLossAbsPct / lossesCount) : 0;

  const profitFactor =
    grossLossAbsPct > 0
      ? round2(grossWinPct / grossLossAbsPct)
      : grossWinPct > 0
        ? round2(grossWinPct)
        : 0;

  const netPnlPct = round2(list.reduce((s, r) => s + r.netPnlPct, 0));
  const expectancyPct = Number((netPnlPct / count).toFixed(3));

  const usdValues = list
    .map((r) => r.netPnlUsd)
    .filter((v): v is number => v !== null && Number.isFinite(v));
  const netPnlUsd =
    usdValues.length > 0
      ? round2(usdValues.reduce((s, v) => s + v, 0))
      : null;

  let equity = 100;
  let peak = 100;
  let maxDrawdownPct = 0;
  for (const r of list) {
    equity *= 1 + r.netPnlPct / 100;
    if (equity > peak) peak = equity;
    const dd = peak > 0 ? ((peak - equity) / peak) * 100 : 0;
    if (dd > maxDrawdownPct) maxDrawdownPct = dd;
  }

  const avgDurationMs = Math.round(
    list.reduce((s, r) => s + Math.max(0, r.durationMs), 0) / count
  );
  const targetHits = list.filter((r) => r.targetHit).length;
  const targetHitRatePct = round2((targetHits / count) * 100);

  return {
    key: params.key,
    labelAr: params.labelAr,
    labelEn: params.labelEn,
    environment: params.environment,
    count,
    winsCount,
    lossesCount,
    winRatePct,
    ciLow95Pct: ci.lowPct,
    ciHigh95Pct: ci.highPct,
    avgWinPct,
    avgLossPct,
    profitFactor,
    expectancyPct,
    maxDrawdownPct: round2(maxDrawdownPct),
    avgDurationMs,
    targetHitRatePct,
    netPnlPct,
    netPnlUsd,
    sufficientSample,
    insufficientLabelAr: sufficientSample
      ? 'عيّنة كافية للتحليل'
      : `غير كافٍ للحكم (${count}/${minSample})`,
    insufficientLabelEn: sufficientSample
      ? 'Sufficient sample'
      : `Insufficient (${count}/${minSample})`,
  };
}

export function classifyLossCause(record: TrainingRecord): TrainingLossCause {
  const ctx = record.entryContext;
  if (
    ctx.btcRegime === 'bearish' ||
    (ctx.btcChange1hPct !== null && ctx.btcChange1hPct <= -0.8)
  ) {
    return 'btc_reversal';
  }
  if (
    (ctx.quoteVolume24h !== null && ctx.quoteVolume24h < 1_000_000) ||
    (ctx.spreadPct !== null && ctx.spreadPct >= 0.25)
  ) {
    return 'weak_liquidity';
  }
  if (
    (ctx.rsi !== null && ctx.rsi >= 72) ||
    (record.maxProfitPct < 0.25 &&
      record.durationMs < 25 * 60_000 &&
      record.netPnlPct <= -1.2)
  ) {
    return 'late_entry';
  }
  if (
    record.exitReason === 'stop_loss' &&
    (record.maxProfitPct >= 0.45 ||
      record.durationMs < 20 * 60_000 ||
      (ctx.atrPct !== null &&
        ctx.atrPct > 0 &&
        Math.abs(record.netPnlPct) < ctx.atrPct * 0.85))
  ) {
    return 'tight_stop';
  }
  if (
    record.exitReason === 'stagnant' ||
    (record.durationMs >= 4 * 3_600_000 &&
      Math.abs(record.netPnlPct) < 1.2 &&
      record.maxProfitPct < 0.8)
  ) {
    return 'stagnant';
  }
  return 'false_breakout';
}

export function diagnoseLosses(records: TrainingRecord[]): TrainingLossDiagnosis {
  const losses = records.filter((r) => r.netPnlPct <= 0);
  const totalLosses = losses.length;
  const total = records.length;

  if (totalLosses === 0) {
    return {
      totalLosses: 0,
      causes: [],
      topCorrelatedConditions: [],
    };
  }

  const byCause = new Map<TrainingLossCause, TrainingRecord[]>();
  for (const r of losses) {
    const c = classifyLossCause(r);
    byCause.set(c, [...(byCause.get(c) || []), r]);
  }

  const causes: LossCauseStat[] = Array.from(byCause.entries())
    .map(([cause, list]) => {
      const meta = LOSS_CAUSE_META[cause];
      const avgLossPct = round2(
        list.reduce((s, r) => s + r.netPnlPct, 0) / list.length
      );
      const sampleConditionsAr: string[] = [];
      const lowScoreCount = list.filter(
        (r) => r.entryContext.score !== null && r.entryContext.score < 70
      ).length;
      if (lowScoreCount > 0) {
        sampleConditionsAr.push(`درجة دخول < 70 (${lowScoreCount} حالة)`);
      }
      const bearishCount = list.filter(
        (r) => r.entryContext.btcRegime === 'bearish'
      ).length;
      if (bearishCount > 0) {
        sampleConditionsAr.push(`BTC هابط (${bearishCount} حالة)`);
      }
      const unalignedMtf = list.filter(
        (r) => r.entryContext.mtfAligned === false
      ).length;
      if (unalignedMtf > 0) {
        sampleConditionsAr.push(`بدون توافق MTF (${unalignedMtf} حالة)`);
      }

      return {
        cause,
        labelAr: meta.ar,
        labelEn: meta.en,
        count: list.length,
        sharePct: round2((list.length / totalLosses) * 100),
        avgLossPct,
        sampleConditionsAr,
      };
    })
    .sort((a, b) => b.count - a.count);

  const baselineLossRatePct = total > 0 ? round2((totalLosses / total) * 100) : 0;

  const conditionChecks: Array<{
    key: string;
    labelAr: string;
    labelEn: string;
    test: (r: TrainingRecord) => boolean;
  }> = [
    {
      key: 'low_score_lt_70',
      labelAr: 'درجة الدخول أقل من 70',
      labelEn: 'Entry Score < 70',
      test: (r) => r.entryContext.score !== null && r.entryContext.score < 70,
    },
    {
      key: 'btc_bearish',
      labelAr: 'دخول أثناء هبوط البيتكوين (BTC Bearish)',
      labelEn: 'Entry during Bearish BTC Regime',
      test: (r) => r.entryContext.btcRegime === 'bearish',
    },
    {
      key: 'mtf_unaligned',
      labelAr: 'غياب توافق الأطر الزمنية (MTF = false)',
      labelEn: 'Unaligned Multi-Timeframe (MTF = false)',
      test: (r) => r.entryContext.mtfAligned === false,
    },
    {
      key: 'high_rsi_gt_72',
      labelAr: 'تشبع شرائي عند الدخول (RSI ≥ 72)',
      labelEn: 'Overbought Entry (RSI ≥ 72)',
      test: (r) => r.entryContext.rsi !== null && r.entryContext.rsi >= 72,
    },
    {
      key: 'wide_spread',
      labelAr: 'فارق عرض وطلب مرتفع (Spread ≥ 0.25%)',
      labelEn: 'Wide Bid-Ask Spread (≥ 0.25%)',
      test: (r) =>
        r.entryContext.spreadPct !== null && r.entryContext.spreadPct >= 0.25,
    },
    {
      key: 'weak_volume_surge',
      labelAr: 'ضعف تدفق الحجم (Volume Ratio < 1.2x)',
      labelEn: 'Low Volume Ratio (< 1.2x)',
      test: (r) =>
        r.entryContext.volumeRatio20 !== null &&
        r.entryContext.volumeRatio20 < 1.2,
    },
    {
      key: 'low_liquidity_1m',
      labelAr: 'سيولة 24س أقل من 1M USDT',
      labelEn: '24h Liquidity < $1M',
      test: (r) =>
        r.entryContext.quoteVolume24h !== null &&
        r.entryContext.quoteVolume24h < 1_000_000,
    },
  ];

  const topCorrelatedConditions: LossConditionCorrelation[] = conditionChecks
    .map((chk) => {
      const matched = records.filter(chk.test);
      if (matched.length < 3) return null;
      const matchingLosses = matched.filter((r) => r.netPnlPct <= 0).length;
      const lossRateWhenPresentPct = round2(
        (matchingLosses / matched.length) * 100
      );
      const liftPct = round2(lossRateWhenPresentPct - baselineLossRatePct);
      return {
        conditionKey: chk.key,
        labelAr: chk.labelAr,
        labelEn: chk.labelEn,
        matchingTotal: matched.length,
        matchingLosses,
        lossRateWhenPresentPct,
        baselineLossRatePct,
        liftPct,
      };
    })
    .filter((item): item is LossConditionCorrelation => Boolean(item))
    .sort((a, b) => b.liftPct - a.liftPct);

  return {
    totalLosses,
    causes,
    topCorrelatedConditions,
  };
}

export function compareWinnersVsLosers(
  records: TrainingRecord[]
): FeatureComparisonMetric[] {
  const winners = records.filter((r) => r.netPnlPct > 0);
  const losers = records.filter((r) => r.netPnlPct <= 0);

  const features: Array<{
    key: string;
    labelAr: string;
    labelEn: string;
    extract: (r: TrainingRecord) => number | null;
    unit?: string;
  }> = [
    {
      key: 'score',
      labelAr: 'درجة الإشارة عند الدخول',
      labelEn: 'Entry Score',
      extract: (r) => r.entryContext.score,
    },
    {
      key: 'rsi',
      labelAr: 'مؤشر القوة النسبية RSI',
      labelEn: 'Entry RSI',
      extract: (r) => r.entryContext.rsi,
    },
    {
      key: 'volumeRatio20',
      labelAr: 'نسبة انفجار الحجم (Vol Ratio)',
      labelEn: 'Volume Ratio (20)',
      extract: (r) => r.entryContext.volumeRatio20,
    },
    {
      key: 'mtfAligned',
      labelAr: 'نسبة توافق الأطر الزمنية MTF (%)',
      labelEn: 'MTF Alignment (%)',
      extract: (r) =>
        r.entryContext.mtfAligned === null
          ? null
          : r.entryContext.mtfAligned
            ? 100
            : 0,
    },
    {
      key: 'atrPct',
      labelAr: 'التذبذب النسبي ATR%',
      labelEn: 'ATR Volatility (%)',
      extract: (r) => r.entryContext.atrPct,
    },
    {
      key: 'spreadPct',
      labelAr: 'فارق السبريد Spread%',
      labelEn: 'Spread (%)',
      extract: (r) => r.entryContext.spreadPct,
    },
    {
      key: 'durationMinutes',
      labelAr: 'مدة الاحتفاظ بالصفقة (دقيقة)',
      labelEn: 'Hold Duration (min)',
      extract: (r) => round2(r.durationMs / 60_000),
    },
  ];

  return features.map((f) => {
    const wVals = winners
      .map(f.extract)
      .filter((v): v is number => v !== null && Number.isFinite(v));
    const lVals = losers
      .map(f.extract)
      .filter((v): v is number => v !== null && Number.isFinite(v));

    const wMean = mean(wVals);
    const lMean = mean(lVals);
    const wMedian = median(wVals);
    const lMedian = median(lVals);
    const diffMean =
      wMean !== null && lMean !== null ? round2(wMean - lMean) : null;

    let effectStrength: FeatureComparisonMetric['effectStrength'] = 'insufficient';
    if (wVals.length >= 5 && lVals.length >= 5 && wMean !== null && lMean !== null) {
      const wVar =
        wVals.reduce((s, v) => s + (v - wMean) ** 2, 0) /
        Math.max(1, wVals.length - 1);
      const lVar =
        lVals.reduce((s, v) => s + (v - lMean) ** 2, 0) /
        Math.max(1, lVals.length - 1);
      const pooledSd = Math.sqrt((wVar + lVar) / 2);
      const cohensD = pooledSd > 0 ? Math.abs(wMean - lMean) / pooledSd : 0;
      if (cohensD >= 0.65) effectStrength = 'high';
      else if (cohensD >= 0.3) effectStrength = 'moderate';
      else effectStrength = 'low';
    }

    let insightAr = 'بيانات غير كافية للمقارنة الإحصائية';
    let insightEn = 'Insufficient non-null values for comparison';
    if (diffMean !== null && wVals.length >= 5 && lVals.length >= 5) {
      const dirAr = diffMean >= 0 ? 'أعلى في الصفقات الرابحة' : 'أقل في الصفقات الرابحة';
      const dirEn = diffMean >= 0 ? 'higher in winners' : 'lower in winners';
      insightAr = `المتوسط ${dirAr} بمقدار ${Math.abs(diffMean).toFixed(2)}`;
      insightEn = `Mean is ${dirEn} by ${Math.abs(diffMean).toFixed(2)}`;
    }

    return {
      featureKey: f.key,
      labelAr: f.labelAr,
      labelEn: f.labelEn,
      winnersCount: wVals.length,
      losersCount: lVals.length,
      winnersMean: wMean,
      losersMean: lMean,
      winnersMedian: wMedian,
      losersMedian: lMedian,
      diffMean,
      effectStrength,
      insightAr,
      insightEn,
    };
  });
}

export function detectStrategyDegradation(
  records: TrainingRecord[],
  nowMs = Date.now()
): DegradationAlert[] {
  const cutoff7d = nowMs - 7 * 86_400_000;
  const byStrategy = new Map<string, TrainingRecord[]>();
  for (const r of records) {
    byStrategy.set(r.strategyKey, [...(byStrategy.get(r.strategyKey) || []), r]);
  }

  const alerts: DegradationAlert[] = [];
  for (const [strategyKey, list] of byStrategy.entries()) {
    const labelAr = list[0]?.strategyLabelAr || strategyKey;
    const labelEn = list[0]?.strategyLabelEn || strategyKey;
    const recent = list.filter((r) => r.exitTime >= cutoff7d);
    const baseline = list.filter((r) => r.exitTime < cutoff7d);

    if (recent.length < 8 || baseline.length < 15) {
      alerts.push({
        strategyKey,
        labelAr,
        labelEn,
        recentCount: recent.length,
        baselineCount: baseline.length,
        recentWinRatePct: recent.length > 0 ? round2((recent.filter((x) => x.netPnlPct > 0).length / recent.length) * 100) : null,
        baselineWinRatePct: baseline.length > 0 ? round2((baseline.filter((x) => x.netPnlPct > 0).length / baseline.length) * 100) : null,
        recentExpectancyPct: recent.length > 0 ? Number((recent.reduce((s, r) => s + r.netPnlPct, 0) / recent.length).toFixed(3)) : null,
        baselineExpectancyPct: baseline.length > 0 ? Number((baseline.reduce((s, r) => s + r.netPnlPct, 0) / baseline.length).toFixed(3)) : null,
        expectancyDeltaPct: null,
        winRateDeltaPct: null,
        severity: 'insufficient_data',
        messageAr: `بيانات غير كافية لكشف التدهور (آخر 7 أيام: ${recent.length}، ما قبلها: ${baseline.length})`,
        messageEn: `Insufficient window comparison (last 7d: ${recent.length}, prior: ${baseline.length})`,
      });
      continue;
    }

    const rMetrics = computeMetricsBucket({
      key: strategyKey,
      labelAr,
      labelEn,
      records: recent,
    });
    const bMetrics = computeMetricsBucket({
      key: strategyKey,
      labelAr,
      labelEn,
      records: baseline,
    });

    const expDelta = round2(
      (rMetrics.expectancyPct ?? 0) - (bMetrics.expectancyPct ?? 0)
    );
    const wrDelta = round2(
      (rMetrics.winRatePct ?? 0) - (bMetrics.winRatePct ?? 0)
    );

    let severity: DegradationAlert['severity'] = 'stable';
    let messageAr = `أداء مستقر مقارنة بالفترة السابقة (${wrDelta >= 0 ? '+' : ''}${wrDelta}% نسبة نجاح)`;
    let messageEn = `Performance stable vs baseline (${wrDelta >= 0 ? '+' : ''}${wrDelta}% win rate)`;

    if (expDelta <= -0.6 || wrDelta <= -15) {
      severity = 'critical';
      messageAr = `تحذير تدهور حاد: تراجع التوقع الصافي (${expDelta}%) ونسبة النجاح (${wrDelta}%) خلال آخر 7 أيام مقارنة بما قبلها`;
      messageEn = `Sharp degradation: expectancy ${expDelta}% and win rate ${wrDelta}% in last 7d vs prior baseline`;
    } else if (expDelta <= -0.25 || wrDelta <= -8) {
      severity = 'watch';
      messageAr = `مراقبة تراجع نسبي: التوقع الصافي (${expDelta}%) ونسبة النجاح (${wrDelta}%) آخر 7 أيام`;
      messageEn = `Mild drift detected: expectancy ${expDelta}% and win rate ${wrDelta}% over last 7d`;
    }

    alerts.push({
      strategyKey,
      labelAr,
      labelEn,
      recentCount: recent.length,
      baselineCount: baseline.length,
      recentWinRatePct: rMetrics.winRatePct,
      baselineWinRatePct: bMetrics.winRatePct,
      recentExpectancyPct: rMetrics.expectancyPct,
      baselineExpectancyPct: bMetrics.expectancyPct,
      expectancyDeltaPct: expDelta,
      winRateDeltaPct: wrDelta,
      severity,
      messageAr,
      messageEn,
    });
  }

  return alerts.sort((a, b) => {
    const order = { critical: 0, watch: 1, stable: 2, insufficient_data: 3 };
    return order[a.severity] - order[b.severity];
  });
}

/**
 * Chronological Train / Test Split (65% Train / 35% Test) for threshold tuning.
 * Guards against overfitting when testing multiple thresholds.
 */
export function evaluateThresholdSplit<T>(params: {
  records: TrainingRecord[];
  candidates: T[];
  predicate: (record: TrainingRecord, candidate: T) => boolean;
  trainRatio?: number;
  minSampleSize?: number;
}): {
  sufficient: boolean;
  bestCandidate: T | null;
  thresholdsTestedCount: number;
  beforeOos: RecommendationOosMetrics | null;
  afterOos: RecommendationOosMetrics | null;
  isTrainGainPct: number;
  oosGainPct: number;
  overfittingWarningAr: string | null;
  overfittingWarningEn: string | null;
} {
  const minSample = params.minSampleSize ?? MIN_TRAINING_SAMPLE_SIZE;
  const sorted = [...params.records].sort((a, b) => a.entryTime - b.entryTime);
  if (sorted.length < minSample || params.candidates.length === 0) {
    return {
      sufficient: false,
      bestCandidate: null,
      thresholdsTestedCount: params.candidates.length,
      beforeOos: null,
      afterOos: null,
      isTrainGainPct: 0,
      oosGainPct: 0,
      overfittingWarningAr: null,
      overfittingWarningEn: null,
    };
  }

  const splitIdx = Math.max(
    Math.floor(sorted.length * (params.trainRatio ?? 0.65)),
    Math.min(sorted.length - 10, 20)
  );
  const trainSet = sorted.slice(0, splitIdx);
  const testSet = sorted.slice(splitIdx);

  const toOosMetrics = (list: TrainingRecord[]): RecommendationOosMetrics => {
    const b = computeMetricsBucket({
      key: 'oos',
      labelAr: 'OOS',
      labelEn: 'OOS',
      records: list,
      minSampleSize: 1,
    });
    return {
      sampleCount: b.count,
      winRatePct: b.winRatePct ?? 0,
      ciLow95Pct: b.ciLow95Pct ?? 0,
      ciHigh95Pct: b.ciHigh95Pct ?? 0,
      expectancyPct: b.expectancyPct ?? 0,
      profitFactor: b.profitFactor ?? 0,
    };
  };

  const trainBase = toOosMetrics(trainSet);
  let chosen: T | null = null;
  let chosenTrainExp = trainBase.expectancyPct;
  let chosenTrainScore = -Infinity;

  for (const cand of params.candidates) {
    const filteredTrain = trainSet.filter((r) => params.predicate(r, cand));
    if (filteredTrain.length < Math.max(8, Math.floor(trainSet.length * 0.3))) {
      continue;
    }
    const m = toOosMetrics(filteredTrain);
    const expGain = m.expectancyPct - trainBase.expectancyPct;
    const score = expGain * Math.sqrt(filteredTrain.length);
    if (expGain > 0.05 && score > chosenTrainScore) {
      chosenTrainScore = score;
      chosen = cand;
      chosenTrainExp = m.expectancyPct;
    }
  }

  if (chosen === null) {
    return {
      sufficient: true,
      bestCandidate: null,
      thresholdsTestedCount: params.candidates.length,
      beforeOos: toOosMetrics(testSet),
      afterOos: null,
      isTrainGainPct: 0,
      oosGainPct: 0,
      overfittingWarningAr: null,
      overfittingWarningEn: null,
    };
  }

  const beforeOos = toOosMetrics(testSet);
  const filteredTest = testSet.filter((r) => params.predicate(r, chosen!));
  if (filteredTest.length < 5) {
    return {
      sufficient: true,
      bestCandidate: null,
      thresholdsTestedCount: params.candidates.length,
      beforeOos,
      afterOos: null,
      isTrainGainPct: 0,
      oosGainPct: 0,
      overfittingWarningAr: null,
      overfittingWarningEn: null,
    };
  }

  const afterOos = toOosMetrics(filteredTest);
  const isTrainGainPct = round2(chosenTrainExp - trainBase.expectancyPct);
  const oosGainPct = round2(afterOos.expectancyPct - beforeOos.expectancyPct);

  let overfittingWarningAr: string | null = null;
  let overfittingWarningEn: string | null = null;

  if (params.candidates.length >= 5) {
    overfittingWarningAr = `تحذير ملاءمة زائدة (Overfitting): تم اختبار ${params.candidates.length} عتبات مرشحة على جزء التدريب — راقب أداء الاختبار الخارجي (OOS) قبل الاعتماد.`;
    overfittingWarningEn = `Overfitting caution: ${params.candidates.length} thresholds were evaluated on train split — verify OOS stability before acting.`;
  }
  if (isTrainGainPct > 0 && oosGainPct < isTrainGainPct * 0.4) {
    overfittingWarningAr = `تحذير تباعد تدريب/اختبار: التحسن على بيانات الاختبار الخارجية (${oosGainPct}%) أقل بشكل ملحوظ من التدريب (${isTrainGainPct}%) — احتمال إفراط ملاءمة.`;
    overfittingWarningEn = `Train/Test divergence warning: OOS gain (${oosGainPct}%) trailed train gain (${isTrainGainPct}%).`;
  }

  return {
    sufficient: true,
    bestCandidate: chosen,
    thresholdsTestedCount: params.candidates.length,
    beforeOos,
    afterOos,
    isTrainGainPct,
    oosGainPct,
    overfittingWarningAr,
    overfittingWarningEn,
  };
}

function buildHeatmap(records: TrainingRecord[]): HeatmapCell[] {
  const map = new Map<string, TrainingRecord[]>();
  for (const r of records) {
    const key = `${r.entryContext.dayOfWeek}:${r.entryContext.hourUtc}`;
    map.set(key, [...(map.get(key) || []), r]);
  }
  const cells: HeatmapCell[] = [];
  for (let day = 0; day < 7; day++) {
    for (let hour = 0; hour < 24; hour++) {
      const list = map.get(`${day}:${hour}`) || [];
      if (list.length === 0) {
        cells.push({
          dayOfWeek: day,
          hourUtc: hour,
          count: 0,
          wins: 0,
          winRatePct: null,
          avgPnlPct: null,
        });
      } else {
        const wins = list.filter((r) => r.netPnlPct > 0).length;
        cells.push({
          dayOfWeek: day,
          hourUtc: hour,
          count: list.length,
          wins,
          winRatePct: round2((wins / list.length) * 100),
          avgPnlPct: round2(
            list.reduce((s, r) => s + r.netPnlPct, 0) / list.length
          ),
        });
      }
    }
  }
  return cells;
}

function buildPnlHistogram(records: TrainingRecord[]): PnlHistogramBucket[] {
  const bins: Array<{ label: string; min: number; max: number }> = [
    { label: '≤ -4%', min: -Infinity, max: -4 },
    { label: '-4%..-2%', min: -4, max: -2 },
    { label: '-2%..-0.5%', min: -2, max: -0.5 },
    { label: '-0.5%..0%', min: -0.5, max: 0 },
    { label: '0%..+1%', min: 0, max: 1 },
    { label: '+1%..+2.5%', min: 1, max: 2.5 },
    { label: '+2.5%..+5%', min: 2.5, max: 5 },
    { label: '> +5%', min: 5, max: Infinity },
  ];

  return bins.map((b) => {
    const count = records.filter((r) =>
      b.min === 0
        ? r.netPnlPct > 0 && r.netPnlPct <= b.max
        : r.netPnlPct > b.min && r.netPnlPct <= b.max
    ).length;
    return {
      rangeLabel: b.label,
      minPct: Number.isFinite(b.min) ? b.min : -10,
      maxPct: Number.isFinite(b.max) ? b.max : 10,
      count,
      isPositive: b.min >= 0,
    };
  });
}

function buildEquityCurve(records: TrainingRecord[]): EquityCurvePoint[] {
  const sorted = [...records].sort((a, b) => a.exitTime - b.exitTime);
  let cumulative = 0;
  return sorted.map((r) => {
    cumulative = round2(cumulative + r.netPnlPct);
    return {
      ts: r.exitTime,
      cumulativePct: cumulative,
      tradePnlPct: r.netPnlPct,
      symbol: r.symbol,
      source: r.source,
    };
  });
}

export function classifyStrategyVerdict(params: {
  metrics: TrainingMetricsBucket;
  degradation: DegradationAlert | null;
  minSampleSize?: number;
}): Pick<
  StrategyHealthVerdict,
  'action' | 'actionLabelAr' | 'actionLabelEn' | 'reasonAr' | 'reasonEn'
> {
  const minSample = params.minSampleSize ?? MIN_TRAINING_SAMPLE_SIZE;
  const m = params.metrics;

  if (!m.sufficientSample || m.count < minSample) {
    return {
      action: 'collect_more_data',
      actionLabelAr: 'اجمع بيانات أكثر',
      actionLabelEn: 'Collect More Data',
      reasonAr: `غير كافٍ للحكم: العيّنة الحالية ${m.count} صفقة فقط (الحد الأدنى الإلزامي ${minSample} صفقة لتجنب الخداع الإحصائي).`,
      reasonEn: `Insufficient sample (${m.count}/${minSample} minimum closed records required).`,
    };
  }

  const pf = m.profitFactor ?? 0;
  const exp = m.expectancyPct ?? 0;
  const ciLow = m.ciLow95Pct ?? 0;
  const ciHigh = m.ciHigh95Pct ?? 100;

  if (
    exp < 0 &&
    (pf < 0.85 ||
      ciHigh < 45 ||
      params.degradation?.severity === 'critical')
  ) {
    return {
      action: 'pause',
      actionLabelAr: 'أوقف مؤقتاً',
      actionLabelEn: 'Pause Temporarily',
      reasonAr: `التوقع الصافي سلبي (${exp}%) مع عامل ربح ${pf} وحد ثقة أعلى ${ciHigh}% — يُوصى بالإيقاف المؤقت والمراجعة.`,
      reasonEn: `Negative expectancy (${exp}%) and PF ${pf} (CI95 upper ${ciHigh}%) — pause recommended.`,
    };
  }

  if (
    exp > 0.15 &&
    pf >= 1.25 &&
    ciLow >= 45 &&
    params.degradation?.severity !== 'critical'
  ) {
    return {
      action: 'enable',
      actionLabelAr: 'فعّل',
      actionLabelEn: 'Enable',
      reasonAr: `توقع صافي إيجابي (${exp}%)، عامل ربح ${pf}، والحد الأدنى لفاصل الثقة 95% هو ${ciLow}% عبر ${m.count} صفقة.`,
      reasonEn: `Positive expectancy (${exp}%), PF ${pf}, CI95 lower bound ${ciLow}% across ${m.count} records.`,
    };
  }

  return {
    action: 'tune',
    actionLabelAr: 'عدّل',
    actionLabelEn: 'Tune',
    reasonAr: `نتائج متباينة (توقع ${exp}%، عامل ربح ${pf}) — تحتاج ضبط عتبة الدخول أو الوقف أو استبعاد الأوقات الضعيفة.`,
    reasonEn: `Mixed performance (expectancy ${exp}%, PF ${pf}) — parameter tuning suggested.`,
  };
}

export function analyzeTrainingDataset(params: {
  allRecords: TrainingRecord[];
  environment?: TrainingEnvironment | 'all_isolated';
  sourceFilter?: TrainingSource | 'all';
  days?: number;
  lastCollectedAt?: number | null;
  nowMs?: number;
}): TrainingOverviewSummary {
  const nowMs = params.nowMs ?? Date.now();
  const environment = params.environment ?? 'all_isolated';
  const isolatedLiveRealCount = params.allRecords.filter(
    (r) => r.environment === 'live_real'
  ).length;
  const isolatedTestnetPaperCount = params.allRecords.filter(
    (r) => r.environment === 'live_testnet' || r.environment === 'paper'
  ).length;

  let scoped = filterRecordsByEnvironment(params.allRecords, environment);
  if (params.sourceFilter && params.sourceFilter !== 'all') {
    scoped = scoped.filter((r) => r.source === params.sourceFilter);
  }
  if (params.days && params.days > 0) {
    const cutoff = nowMs - params.days * 86_400_000;
    scoped = scoped.filter((r) => r.exitTime >= cutoff);
  }

  const overall = computeMetricsBucket({
    key: 'overall',
    labelAr: 'الإجمالي',
    labelEn: 'Overall',
    records: scoped,
  });

  // Group by Source
  const sourceOrder: TrainingSource[] = [
    'pump',
    'scalping_auto',
    'scalping_pinned',
    'telegram_signal',
    'pre_explosion',
    'whale_wall',
    'manual',
    'paper',
    'live_testnet',
    'live_real',
  ];
  const bySource: TrainingMetricsBucket[] = sourceOrder.map((src) => {
    const subset = scoped.filter((r) => r.source === src);
    const meta = SOURCE_LABELS[src];
    return computeMetricsBucket({
      key: src,
      labelAr: meta.ar,
      labelEn: meta.en,
      records: subset,
      environment: subset[0]?.environment,
    });
  });

  // Group by Strategy + Degradation + Health Verdict
  const degradationAlerts = detectStrategyDegradation(scoped, nowMs);
  const degByStrat = new Map(
    degradationAlerts.map((d) => [d.strategyKey, d])
  );
  const stratGroups = new Map<string, TrainingRecord[]>();
  for (const r of scoped) {
    stratGroups.set(r.strategyKey, [
      ...(stratGroups.get(r.strategyKey) || []),
      r,
    ]);
  }

  const rawStrategies = Array.from(stratGroups.entries()).map(
    ([strategyKey, list]) => {
      const labelAr = list[0]?.strategyLabelAr || strategyKey;
      const labelEn = list[0]?.strategyLabelEn || strategyKey;
      const metrics = computeMetricsBucket({
        key: strategyKey,
        labelAr,
        labelEn,
        records: list,
      });
      const degradation = degByStrat.get(strategyKey) || null;
      const verdict = classifyStrategyVerdict({ metrics, degradation });
      return {
        strategyKey,
        labelAr,
        labelEn,
        metrics,
        degradation,
        ...verdict,
      };
    }
  );

  // Rank sufficient-sample strategies first by expectancy descending, then insufficient
  rawStrategies.sort((a, b) => {
    if (a.metrics.sufficientSample !== b.metrics.sufficientSample) {
      return a.metrics.sufficientSample ? -1 : 1;
    }
    const expDiff =
      (b.metrics.expectancyPct ?? -999) - (a.metrics.expectancyPct ?? -999);
    if (expDiff !== 0) return expDiff;
    return b.metrics.count - a.metrics.count;
  });

  const byStrategy: StrategyHealthVerdict[] = rawStrategies.map((s, idx) => ({
    ...s,
    rank: idx + 1,
  }));

  // Group by Symbol
  const symMap = new Map<string, TrainingRecord[]>();
  for (const r of scoped) {
    symMap.set(r.symbol, [...(symMap.get(r.symbol) || []), r]);
  }
  const bySymbol = Array.from(symMap.entries())
    .map(([sym, list]) =>
      computeMetricsBucket({
        key: sym,
        labelAr: sym,
        labelEn: sym,
        records: list,
      })
    )
    .sort((a, b) => (b.netPnlPct ?? 0) - (a.netPnlPct ?? 0));

  // Group by Timeframe
  const tfMap = new Map<string, TrainingRecord[]>();
  for (const r of scoped) {
    tfMap.set(r.timeframe, [...(tfMap.get(r.timeframe) || []), r]);
  }
  const byTimeframe = Array.from(tfMap.entries())
    .map(([tf, list]) =>
      computeMetricsBucket({
        key: tf,
        labelAr: tf,
        labelEn: tf,
        records: list,
      })
    )
    .sort((a, b) => b.count - a.count);

  // Group by Hour UTC
  const hourMap = new Map<number, TrainingRecord[]>();
  for (const r of scoped) {
    const h = r.entryContext.hourUtc;
    hourMap.set(h, [...(hourMap.get(h) || []), r]);
  }
  const byHourUtc = Array.from(hourMap.entries())
    .map(([hour, list]) =>
      computeMetricsBucket({
        key: String(hour).padStart(2, '0'),
        labelAr: `${String(hour).padStart(2, '0')}:00 UTC`,
        labelEn: `${String(hour).padStart(2, '0')}:00 UTC`,
        records: list,
      })
    )
    .sort((a, b) => Number(a.key) - Number(b.key));

  // Group by BTC Regime
  const regMap = new Map<string, TrainingRecord[]>();
  for (const r of scoped) {
    const reg = r.entryContext.btcRegime || 'unknown';
    regMap.set(reg, [...(regMap.get(reg) || []), r]);
  }
  const byBtcRegime = Array.from(regMap.entries())
    .map(([reg, list]) => {
      const lbl = BTC_REGIME_LABELS[reg] || { ar: reg, en: reg };
      return computeMetricsBucket({
        key: reg,
        labelAr: lbl.ar,
        labelEn: lbl.en,
        records: list,
      });
    })
    .sort((a, b) => b.count - a.count);

  // Exit reasons breakdown
  const exitMap = new Map<string, TrainingRecord[]>();
  for (const r of scoped) {
    exitMap.set(r.exitReason, [...(exitMap.get(r.exitReason) || []), r]);
  }
  const byExitReason = Array.from(exitMap.entries())
    .map(([reason, list]) => {
      const lbl = EXIT_REASON_LABELS[reason] || { ar: reason, en: reason };
      return computeMetricsBucket({
        key: reason,
        labelAr: lbl.ar,
        labelEn: lbl.en,
        records: list,
      });
    })
    .sort((a, b) => b.count - a.count);

  const sortedByPnlDesc = [...scoped].sort((a, b) => b.netPnlPct - a.netPnlPct);
  const bestTrades = sortedByPnlDesc.filter((r) => r.netPnlPct > 0).slice(0, 15);
  const worstTrades = [...sortedByPnlDesc]
    .reverse()
    .filter((r) => r.netPnlPct <= 0)
    .slice(0, 15);

  return {
    environment,
    isolatedLiveRealCount,
    isolatedTestnetPaperCount,
    totalClosedRecords: scoped.length,
    sufficientForJudgment: scoped.length >= MIN_TRAINING_SAMPLE_SIZE,
    minRequiredSample: MIN_TRAINING_SAMPLE_SIZE,
    overall,
    bySource,
    byStrategy,
    bySymbol,
    byTimeframe,
    byHourUtc,
    byBtcRegime,
    equityCurve: buildEquityCurve(scoped),
    heatmap: buildHeatmap(scoped),
    pnlHistogram: buildPnlHistogram(scoped),
    byExitReason,
    lossDiagnosis: diagnoseLosses(scoped),
    featureComparison: compareWinnersVsLosers(scoped),
    degradationAlerts,
    bestTrades,
    worstTrades,
    lastCollectedAt: params.lastCollectedAt ?? null,
    disclaimerAr: TRAINING_DISCLAIMER_AR,
    disclaimerEn: TRAINING_DISCLAIMER_EN,
  };
}
