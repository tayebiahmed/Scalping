import { wilsonConfidenceInterval } from './calibration.ts';
import type {
  TrainingAnalysisReport,
  TrainingConditionCorrelation,
  TrainingDegradationItem,
  TrainingEnvironment,
  TrainingEnvironmentSummary,
  TrainingEquityPoint,
  TrainingExitReason,
  TrainingFeatureComparisonItem,
  TrainingHeatmapCell,
  TrainingLossCategory,
  TrainingLossDiagnosticItem,
  TrainingPerformanceMetrics,
  TrainingPnlBucket,
  TrainingRecord,
  TrainingSource,
} from './trainingTypes.ts';

export const MIN_SAMPLE_FOR_RECOMMENDATION = 30;

export const TRAINING_SOURCE_LABELS: Record<
  TrainingSource,
  { labelAr: string; labelEn: string }
> = {
  pump: { labelAr: 'بامب واستثمار', labelEn: 'Pump & Invest' },
  scalping_auto: { labelAr: 'سكالبينغ تلقائي', labelEn: 'Auto Scalping' },
  scalping_pinned: { labelAr: 'سكالبينغ مثبّت', labelEn: 'Pinned Scalp' },
  telegram_signal: { labelAr: 'إشارات تيليجرام', labelEn: 'Telegram Signal' },
  pre_explosion: { labelAr: 'ما قبل الانفجار', labelEn: 'Pre-Explosion' },
  whale_wall: { labelAr: 'جدران الحيتان وـ CVD', labelEn: 'Whale Walls & CVD' },
  manual: { labelAr: 'تداول يدوي', labelEn: 'Manual' },
  paper: { labelAr: 'محفظة تجريبية (Paper)', labelEn: 'Paper Portfolio' },
  live_testnet: { labelAr: 'تيست نت (Testnet)', labelEn: 'Binance Testnet' },
  live_real: { labelAr: 'حساب حقيقي (Real)', labelEn: 'Live Real' },
};

export const TRAINING_ENVIRONMENT_LABELS: Record<
  TrainingEnvironment,
  { labelAr: string; labelEn: string }
> = {
  live_real: { labelAr: 'تداول حقيقي (Live Real)', labelEn: 'Live Real Account' },
  live_testnet: { labelAr: 'بيئة اختبار Binance Testnet', labelEn: 'Binance Testnet' },
  paper: { labelAr: 'المحاكاة الورقية (Paper)', labelEn: 'Paper Simulation' },
  signal_tracking: { labelAr: 'تتبع الإشارات (Scanner / Telegram)', labelEn: 'Signal Outcome Tracking' },
};

export const TRAINING_LOSS_CATEGORY_LABELS: Record<
  TrainingLossCategory,
  { labelAr: string; labelEn: string }
> = {
  late_entry: { labelAr: 'دخول متأخر / درجة منخفضة', labelEn: 'Late Entry / Low Score' },
  tight_stop: { labelAr: 'وقف ضيق / ذبذبة سريعة', labelEn: 'Tight Stop / Fast Whipsaw' },
  false_breakout: { labelAr: 'اختراق كاذب (ارتد بعد ربح)', labelEn: 'False Breakout Reversal' },
  weak_liquidity: { labelAr: 'سيولة ضعيفة / سبريد عالٍ', labelEn: 'Weak Liquidity / Wide Spread' },
  btc_reversal: { labelAr: 'انعكاس سوق BTC', labelEn: 'BTC Market Reversal' },
  stagnant: { labelAr: 'سوق راكد / وقف زمني', labelEn: 'Stagnant / Time-Stop' },
  unclassified: { labelAr: 'خسارة عامة أخرى', labelEn: 'General / Other Loss' },
};

export const TRAINING_EXIT_REASON_LABELS: Record<
  TrainingExitReason,
  { labelAr: string; labelEn: string }
> = {
  target: { labelAr: 'تحقق الهدف', labelEn: 'Target Hit' },
  stop: { labelAr: 'ضرب وقف الخسارة', labelEn: 'Stop-Loss' },
  stagnant: { labelAr: 'إغلاق راكد / زمني', labelEn: 'Stagnant / Time-Stop' },
  reversal: { labelAr: 'انعكاس اتجاه', labelEn: 'Trend Reversal' },
  manual: { labelAr: 'إغلاق يدوي', labelEn: 'Manual Close' },
  active: { labelAr: 'صفقة مفتوحة', labelEn: 'Open / Active' },
};

const BTC_REGIME_LABELS: Record<string, { labelAr: string; labelEn: string }> = {
  risk_on: { labelAr: 'BTC إيجابي (Risk-On)', labelEn: 'BTC Bullish (Risk-On)' },
  caution: { labelAr: 'BTC حذر / عرضي', labelEn: 'BTC Caution / Sideways' },
  risk_off: { labelAr: 'BTC سلبي (Risk-Off)', labelEn: 'BTC Bearish (Risk-Off)' },
  unknown: { labelAr: 'غير مسجّل', labelEn: 'Unrecorded' },
};

function isClosedRecord(r: TrainingRecord): boolean {
  return r.exitTime !== null && r.exitReason !== 'active';
}

export function computePerformanceMetrics(
  records: TrainingRecord[],
  meta: { key: string; labelAr: string; labelEn: string },
  minSample = MIN_SAMPLE_FOR_RECOMMENDATION
): TrainingPerformanceMetrics {
  const totalCount = records.length;
  const closed = records
    .filter(isClosedRecord)
    .sort((a, b) => (a.exitTime ?? a.entryTime) - (b.exitTime ?? b.entryTime));
  const closedCount = closed.length;

  const wins = closed.filter((r) => r.netPnlPct > 0);
  const losses = closed.filter((r) => r.netPnlPct <= 0);
  const winsCount = wins.length;
  const lossesCount = losses.length;

  const winRatePct = closedCount > 0 ? Number(((winsCount / closedCount) * 100).toFixed(1)) : 0;
  const ci = wilsonConfidenceInterval(winsCount, closedCount);

  const avgWinPct =
    winsCount > 0
      ? Number((wins.reduce((s, r) => s + r.netPnlPct, 0) / winsCount).toFixed(2))
      : 0;
  const avgLossPct =
    lossesCount > 0
      ? Number((losses.reduce((s, r) => s + r.netPnlPct, 0) / lossesCount).toFixed(2))
      : 0;

  const grossWin = wins.reduce((s, r) => s + r.netPnlPct, 0);
  const grossLoss = Math.abs(losses.reduce((s, r) => s + r.netPnlPct, 0));
  const profitFactor =
    grossLoss > 0
      ? Number((grossWin / grossLoss).toFixed(2))
      : grossWin > 0
        ? Number(grossWin.toFixed(2))
        : 0;

  const expectancyPct =
    closedCount > 0
      ? Number((closed.reduce((s, r) => s + r.netPnlPct, 0) / closedCount).toFixed(3))
      : 0;

  let equity = 100;
  let peak = 100;
  let maxDrawdownPct = 0;
  for (const r of closed) {
    equity *= Math.max(0.01, 1 + r.netPnlPct / 100);
    if (equity > peak) peak = equity;
    const dd = peak > 0 ? ((peak - equity) / peak) * 100 : 0;
    if (dd > maxDrawdownPct) maxDrawdownPct = dd;
  }

  const netProfitUsd = Number(
    closed.reduce((s, r) => s + (r.netPnlUsd ?? 0), 0).toFixed(2)
  );
  const avgDurationMs =
    closedCount > 0
      ? Math.round(closed.reduce((s, r) => s + Math.max(0, r.durationMs), 0) / closedCount)
      : 0;
  const targetHitCount = closed.filter((r) => r.exitReason === 'target').length;
  const targetHitRatePct =
    closedCount > 0 ? Number(((targetHitCount / closedCount) * 100).toFixed(1)) : 0;

  const sufficientSample = closedCount >= minSample;
  const confidenceBadge: TrainingPerformanceMetrics['confidenceBadge'] =
    closedCount >= 60 ? 'high' : closedCount >= minSample ? 'medium' : 'insufficient';

  return {
    key: meta.key,
    labelAr: meta.labelAr,
    labelEn: meta.labelEn,
    totalCount,
    closedCount,
    winsCount,
    lossesCount,
    winRatePct,
    winRateCiLow95Pct: ci.lowPct,
    winRateCiHigh95Pct: ci.highPct,
    avgWinPct,
    avgLossPct,
    profitFactor,
    expectancyPct,
    netProfitPct: Number((equity - 100).toFixed(2)),
    netProfitUsd,
    maxDrawdownPct: Number(maxDrawdownPct.toFixed(2)),
    avgDurationMs,
    targetHitRatePct,
    sufficientSample,
    confidenceBadge,
    ...(sufficientSample
      ? {}
      : {
          insufficientReasonAr: `غير كافٍ للحكم (${closedCount}/${minSample} صفقة مغلقة)`,
          insufficientReasonEn: `Insufficient data (${closedCount}/${minSample} closed trades)`,
        }),
  };
}

function groupAndCompute(
  records: TrainingRecord[],
  keyFn: (r: TrainingRecord) => string,
  labelFn: (key: string, sample: TrainingRecord) => { labelAr: string; labelEn: string },
  minSample: number
): TrainingPerformanceMetrics[] {
  const buckets = new Map<string, TrainingRecord[]>();
  for (const r of records) {
    const key = keyFn(r);
    const list = buckets.get(key);
    if (list) list.push(r);
    else buckets.set(key, [r]);
  }
  const out: TrainingPerformanceMetrics[] = [];
  for (const [key, list] of buckets.entries()) {
    const labels = labelFn(key, list[0]);
    out.push(computePerformanceMetrics(list, { key, ...labels }, minSample));
  }
  return out.sort((a, b) => {
    if (a.sufficientSample !== b.sufficientSample) return a.sufficientSample ? -1 : 1;
    if (b.expectancyPct !== a.expectancyPct) return b.expectancyPct - a.expectancyPct;
    return b.closedCount - a.closedCount;
  });
}

export function diagnoseLosses(records: TrainingRecord[]): TrainingLossDiagnosticItem[] {
  const losses = records.filter((r) => isClosedRecord(r) && r.netPnlPct <= 0);
  if (losses.length === 0) return [];

  const grouped = new Map<TrainingLossCategory, TrainingRecord[]>();
  for (const r of losses) {
    const cat: TrainingLossCategory = r.lossCategory ?? 'unclassified';
    const list = grouped.get(cat);
    if (list) list.push(r);
    else grouped.set(cat, [r]);
  }

  const out: TrainingLossDiagnosticItem[] = [];
  for (const [cat, list] of grouped.entries()) {
    const labels = TRAINING_LOSS_CATEGORY_LABELS[cat];
    const sumImpact = list.reduce((s, r) => s + r.netPnlPct, 0);
    out.push({
      category: cat,
      labelAr: labels.labelAr,
      labelEn: labels.labelEn,
      count: list.length,
      shareOfLossesPct: Number(((list.length / losses.length) * 100).toFixed(1)),
      avgLossPct: Number((sumImpact / list.length).toFixed(2)),
      totalLossImpactPct: Number(sumImpact.toFixed(2)),
    });
  }
  return out.sort((a, b) => b.count - a.count);
}

export function analyzeLossConditionCorrelations(
  records: TrainingRecord[]
): TrainingConditionCorrelation[] {
  const closed = records.filter(isClosedRecord);
  const defs: Array<{
    key: string;
    labelAr: string;
    labelEn: string;
    applicable: (r: TrainingRecord) => boolean;
    present: (r: TrainingRecord) => boolean;
  }> = [
    {
      key: 'low_score_lt_68',
      labelAr: 'دخول بدرجة توافق < 68',
      labelEn: 'Entry Score < 68',
      applicable: (r) => r.context.score !== null,
      present: (r) => (r.context.score ?? 100) < 68,
    },
    {
      key: 'mtf_unaligned',
      labelAr: 'عدم توافق الأطر الزمنية (MTF Off)',
      labelEn: 'MTF Unaligned at Entry',
      applicable: (r) => r.context.mtfAligned !== null,
      present: (r) => r.context.mtfAligned === false,
    },
    {
      key: 'btc_risk_off',
      labelAr: 'دخول أثناء سلبية BTC (Risk-Off)',
      labelEn: 'Entered During BTC Risk-Off',
      applicable: (r) => r.context.btcRegime !== 'unknown',
      present: (r) => r.context.btcRegime === 'risk_off',
    },
    {
      key: 'weak_volume_ratio',
      labelAr: 'ضعف حجم التداول (< 1.1x متوسط 20 شمعة)',
      labelEn: 'Weak Volume Ratio (< 1.1x avg20)',
      applicable: (r) => r.context.volumeRatio !== null,
      present: (r) => (r.context.volumeRatio ?? 2) < 1.1,
    },
    {
      key: 'wide_spread',
      labelAr: 'سبريد مرتفع (> 0.05%)',
      labelEn: 'Wide Spread (> 0.05%)',
      applicable: (r) => r.context.spreadPct !== null,
      present: (r) => (r.context.spreadPct ?? 0) > 0.05,
    },
    {
      key: 'overbought_rsi',
      labelAr: 'تشبع شرائي عند الدخول (RSI ≥ 68)',
      labelEn: 'High Entry RSI (≥ 68)',
      applicable: (r) => r.context.rsi !== null,
      present: (r) => (r.context.rsi ?? 0) >= 68,
    },
  ];

  const results: TrainingConditionCorrelation[] = [];
  for (const def of defs) {
    const eligible = closed.filter(def.applicable);
    const presentList = eligible.filter(def.present);
    const absentList = eligible.filter((r) => !def.present(r));
    if (presentList.length === 0 && absentList.length === 0) continue;

    const presentLossRate =
      presentList.length > 0
        ? (presentList.filter((r) => r.netPnlPct <= 0).length / presentList.length) * 100
        : 0;
    const absentLossRate =
      absentList.length > 0
        ? (absentList.filter((r) => r.netPnlPct <= 0).length / absentList.length) * 100
        : 0;

    results.push({
      conditionKey: def.key,
      labelAr: def.labelAr,
      labelEn: def.labelEn,
      presentCount: presentList.length,
      presentLossRatePct: Number(presentLossRate.toFixed(1)),
      absentCount: absentList.length,
      absentLossRatePct: Number(absentLossRate.toFixed(1)),
      lossRateLiftPct: Number((presentLossRate - absentLossRate).toFixed(1)),
      sufficientSample: presentList.length >= 10 && absentList.length >= 10,
    });
  }
  return results.sort((a, b) => b.lossRateLiftPct - a.lossRateLiftPct);
}

export function compareWinnersVsLosers(
  records: TrainingRecord[]
): TrainingFeatureComparisonItem[] {
  const closed = records.filter(isClosedRecord);
  const wins = closed.filter((r) => r.netPnlPct > 0);
  const losses = closed.filter((r) => r.netPnlPct <= 0);

  const features: Array<{
    key: string;
    labelAr: string;
    labelEn: string;
    extract: (r: TrainingRecord) => number | null;
  }> = [
    { key: 'score', labelAr: 'درجة التقييم عند الدخول', labelEn: 'Entry Score', extract: (r) => r.context.score },
    { key: 'rsi', labelAr: 'مؤشر القوة النسبية (RSI)', labelEn: 'RSI (14)', extract: (r) => r.context.rsi },
    { key: 'volumeRatio', labelAr: 'نسبة الحجم (Volume Ratio)', labelEn: 'Volume Ratio (20)', extract: (r) => r.context.volumeRatio },
    { key: 'atrPct', labelAr: 'التذبذب النسبي (ATR%)', labelEn: 'ATR %', extract: (r) => r.context.atrPct },
    { key: 'takerBuyPct', labelAr: 'نسبة المشتري المباشر (Taker Buy %)', labelEn: 'Taker Buy %', extract: (r) => r.context.takerBuyPct },
    { key: 'spreadPct', labelAr: 'السبريد (Spread %)', labelEn: 'Spread %', extract: (r) => r.context.spreadPct },
    {
      key: 'mtfAligned',
      labelAr: 'توافق الأطر (%)',
      labelEn: 'MTF Aligned (%)',
      extract: (r) => (r.context.mtfAligned === null ? null : r.context.mtfAligned ? 100 : 0),
    },
  ];

  const avgOf = (list: TrainingRecord[], fn: (r: TrainingRecord) => number | null) => {
    const vals = list.map(fn).filter((v): v is number => v !== null && Number.isFinite(v));
    if (vals.length === 0) return { avg: null, n: 0 };
    return {
      avg: Number((vals.reduce((s, x) => s + x, 0) / vals.length).toFixed(2)),
      n: vals.length,
    };
  };

  return features.map((f) => {
    const w = avgOf(wins, f.extract);
    const l = avgOf(losses, f.extract);
    const delta = w.avg !== null && l.avg !== null ? Number((w.avg - l.avg).toFixed(2)) : null;
    const minN = Math.min(w.n, l.n);
    const noteAr =
      minN < 15
        ? 'عيّنة ميزة محدودة (< 15)'
        : delta === null
          ? 'بيانات غير متوفرة'
          : Math.abs(delta) < 0.05
            ? 'فرق طفيف إحصائياً'
            : delta > 0
              ? 'أعلى في الصفقات الرابحة'
              : 'أعلى في الصفقات الخاسرة';
    const noteEn =
      minN < 15
        ? 'Small feature sample (< 15)'
        : delta === null
          ? 'Data unavailable'
          : Math.abs(delta) < 0.05
            ? 'Negligible difference'
            : delta > 0
              ? 'Higher in winning trades'
              : 'Higher in losing trades';

    return {
      featureKey: f.key,
      labelAr: f.labelAr,
      labelEn: f.labelEn,
      winnersAvg: w.avg,
      losersAvg: l.avg,
      delta,
      winnersSample: w.n,
      losersSample: l.n,
      noteAr,
      noteEn,
    };
  });
}

export function detectPerformanceDegradation(
  records: TrainingRecord[],
  nowMs = Date.now()
): TrainingDegradationItem[] {
  const closed = records.filter(isClosedRecord);
  const cutoff7d = nowMs - 7 * 86_400_000;

  const byStrategy = new Map<string, TrainingRecord[]>();
  for (const r of closed) {
    const list = byStrategy.get(r.strategy);
    if (list) list.push(r);
    else byStrategy.set(r.strategy, [r]);
  }

  const out: TrainingDegradationItem[] = [];
  for (const [strategy, list] of byStrategy.entries()) {
    const recent = list.filter((r) => (r.exitTime ?? r.entryTime) >= cutoff7d);
    const prior = list.filter((r) => (r.exitTime ?? r.entryTime) < cutoff7d);
    const labelAr = list[0]?.strategyLabelAr || strategy;
    const labelEn = list[0]?.strategyLabelEn || strategy;

    const rStats = computePerformanceMetrics(recent, { key: strategy, labelAr, labelEn }, 5);
    const pStats = computePerformanceMetrics(prior, { key: strategy, labelAr, labelEn }, 10);

    const insufficientData = recent.length < 5 || prior.length < 10;
    const winRateDeltaPct = Number((rStats.winRatePct - pStats.winRatePct).toFixed(1));
    const expectancyDeltaPct = Number((rStats.expectancyPct - pStats.expectancyPct).toFixed(3));
    const degraded =
      !insufficientData &&
      (winRateDeltaPct <= -12 || expectancyDeltaPct <= -0.45);

    const summaryAr = insufficientData
      ? `بيانات مقارنة 7 أيام غير كافية (الأخيرة: ${recent.length}، السابقة: ${prior.length})`
      : degraded
        ? `تدهور ملحوظ آخر 7 أيام: تغير النجاح ${winRateDeltaPct}% والتوقع ${expectancyDeltaPct}%`
        : `أداء مستقر خلال آخر 7 أيام مقارنة بالسابق (فرق النجاح ${winRateDeltaPct >= 0 ? '+' : ''}${winRateDeltaPct}%)`;

    const summaryEn = insufficientData
      ? `Insufficient 7d vs prior comparison sample (recent: ${recent.length}, prior: ${prior.length})`
      : degraded
        ? `7d degradation alert: Win rate delta ${winRateDeltaPct}%, expectancy delta ${expectancyDeltaPct}%`
        : `Stable 7d performance vs baseline (Win rate delta ${winRateDeltaPct >= 0 ? '+' : ''}${winRateDeltaPct}%)`;

    out.push({
      strategy,
      labelAr,
      labelEn,
      recent7dTrades: recent.length,
      priorTrades: prior.length,
      recent7dWinRatePct: rStats.winRatePct,
      priorWinRatePct: pStats.winRatePct,
      winRateDeltaPct,
      recent7dExpectancyPct: rStats.expectancyPct,
      priorExpectancyPct: pStats.expectancyPct,
      expectancyDeltaPct,
      degraded,
      insufficientData,
      summaryAr,
      summaryEn,
    });
  }

  return out.sort((a, b) => {
    if (a.degraded !== b.degraded) return a.degraded ? -1 : 1;
    return b.recent7dTrades - a.recent7dTrades;
  });
}

function buildDayHourHeatmap(records: TrainingRecord[]): TrainingHeatmapCell[] {
  const closed = records.filter(isClosedRecord);
  const grid = new Map<string, TrainingRecord[]>();
  for (const r of closed) {
    const key = `${r.context.dayOfWeekUtc}:${r.context.hourUtc}`;
    const list = grid.get(key);
    if (list) list.push(r);
    else grid.set(key, [r]);
  }
  const cells: TrainingHeatmapCell[] = [];
  for (let day = 0; day < 7; day++) {
    for (let hour = 0; hour < 24; hour++) {
      const list = grid.get(`${day}:${hour}`) ?? [];
      if (list.length === 0) {
        cells.push({
          dayOfWeekUtc: day,
          hourUtc: hour,
          tradesCount: 0,
          winRatePct: 0,
          expectancyPct: 0,
          netProfitPct: 0,
        });
      } else {
        const wins = list.filter((r) => r.netPnlPct > 0).length;
        const sum = list.reduce((s, r) => s + r.netPnlPct, 0);
        cells.push({
          dayOfWeekUtc: day,
          hourUtc: hour,
          tradesCount: list.length,
          winRatePct: Number(((wins / list.length) * 100).toFixed(1)),
          expectancyPct: Number((sum / list.length).toFixed(2)),
          netProfitPct: Number(sum.toFixed(2)),
        });
      }
    }
  }
  return cells;
}

function buildPnlDistribution(records: TrainingRecord[]): TrainingPnlBucket[] {
  const closed = records.filter(isClosedRecord);
  const bins: Array<{ label: string; min: number; max: number }> = [
    { label: '≤ -2%', min: -Infinity, max: -2 },
    { label: '-2% .. -1%', min: -2, max: -1 },
    { label: '-1% .. 0%', min: -1, max: 0 },
    { label: '0% .. +1%', min: 0, max: 1 },
    { label: '+1% .. +2%', min: 1, max: 2 },
    { label: '≥ +2%', min: 2, max: Infinity },
  ];

  return bins.map((b) => {
    const matched = closed.filter((r) => {
      if (b.min === -Infinity) return r.netPnlPct <= b.max;
      if (b.max === Infinity) return r.netPnlPct >= b.min;
      if (b.max === 0) return r.netPnlPct > b.min && r.netPnlPct <= 0;
      if (b.min === 0) return r.netPnlPct > 0 && r.netPnlPct < b.max;
      return r.netPnlPct > b.min && r.netPnlPct <= b.max;
    });
    return {
      label: b.label,
      minPct: b.min,
      maxPct: b.max,
      count: matched.length,
      wins: matched.filter((m) => m.netPnlPct > 0).length,
      losses: matched.filter((m) => m.netPnlPct <= 0).length,
    };
  });
}

function buildEquityCurve(records: TrainingRecord[]): TrainingEquityPoint[] {
  const closed = records
    .filter(isClosedRecord)
    .sort((a, b) => (a.exitTime ?? a.entryTime) - (b.exitTime ?? b.entryTime));

  let equity = 100;
  let cumUsd = 0;
  return closed.map((r, idx) => {
    equity *= Math.max(0.01, 1 + r.netPnlPct / 100);
    cumUsd += r.netPnlUsd ?? 0;
    return {
      ts: r.exitTime ?? r.entryTime,
      tradeIndex: idx + 1,
      symbol: r.symbol,
      netPnlPct: r.netPnlPct,
      cumulativeReturnPct: Number((equity - 100).toFixed(2)),
      cumulativePnlUsd: Number(cumUsd.toFixed(2)),
    };
  });
}

export function filterTrainingRecords(
  records: TrainingRecord[],
  filters?: {
    environment?: TrainingEnvironment | 'all';
    source?: TrainingSource | 'all';
    strategy?: string | 'all';
    period?: 'all' | '7d' | '30d' | '90d';
    outcome?: 'all' | 'win' | 'loss' | 'active';
    symbol?: string;
    nowMs?: number;
  }
): TrainingRecord[] {
  const nowMs = filters?.nowMs ?? Date.now();
  const minTs =
    filters?.period === '7d'
      ? nowMs - 7 * 86_400_000
      : filters?.period === '30d'
        ? nowMs - 30 * 86_400_000
        : filters?.period === '90d'
          ? nowMs - 90 * 86_400_000
          : 0;
  const symQuery = filters?.symbol?.trim().toUpperCase();

  return records.filter((r) => {
    if (filters?.environment && filters.environment !== 'all' && r.environment !== filters.environment) {
      return false;
    }
    if (filters?.source && filters.source !== 'all' && r.source !== filters.source) {
      return false;
    }
    if (filters?.strategy && filters.strategy !== 'all' && r.strategy !== filters.strategy) {
      return false;
    }
    if (minTs > 0 && r.entryTime < minTs) {
      return false;
    }
    if (symQuery && !r.symbol.includes(symQuery)) {
      return false;
    }
    if (filters?.outcome === 'win' && (!isClosedRecord(r) || r.netPnlPct <= 0)) {
      return false;
    }
    if (filters?.outcome === 'loss' && (!isClosedRecord(r) || r.netPnlPct > 0)) {
      return false;
    }
    if (filters?.outcome === 'active' && isClosedRecord(r)) {
      return false;
    }
    return true;
  });
}

/**
 * Pure comprehensive quantitative analyzer.
 * Strictly keeps testnet/paper separated in environment summaries and enforces N >= 30 sample rules.
 */
export function analyzeTrainingRecords(
  allRecords: TrainingRecord[],
  options?: {
    minSample?: number;
    nowMs?: number;
  }
): TrainingAnalysisReport {
  const minSample = options?.minSample ?? MIN_SAMPLE_FOR_RECOMMENDATION;
  const nowMs = options?.nowMs ?? Date.now();
  const closed = allRecords.filter(isClosedRecord);

  const envOrder: TrainingEnvironment[] = [
    'live_real',
    'live_testnet',
    'paper',
    'signal_tracking',
  ];
  const byEnvironment: TrainingEnvironmentSummary[] = envOrder.map((env) => {
    const list = allRecords.filter((r) => r.environment === env);
    const labels = TRAINING_ENVIRONMENT_LABELS[env];
    return {
      environment: env,
      labelAr: labels.labelAr,
      labelEn: labels.labelEn,
      metrics: computePerformanceMetrics(list, { key: env, ...labels }, minSample),
    };
  });

  const byStrategy = groupAndCompute(
    allRecords,
    (r) => r.strategy,
    (key, s) => ({ labelAr: s.strategyLabelAr || key, labelEn: s.strategyLabelEn || key }),
    minSample
  );

  const bySource = groupAndCompute(
    allRecords,
    (r) => r.source,
    (key) => TRAINING_SOURCE_LABELS[key as TrainingSource] || { labelAr: key, labelEn: key },
    minSample
  );

  const bySymbol = groupAndCompute(
    allRecords,
    (r) => r.symbol,
    (key) => ({ labelAr: key, labelEn: key }),
    minSample
  );

  const byTimeframe = groupAndCompute(
    allRecords,
    (r) => r.timeframe || 'unknown',
    (key) => ({ labelAr: key, labelEn: key }),
    minSample
  );

  const byHourUtc = groupAndCompute(
    allRecords,
    (r) => String(r.context.hourUtc).padStart(2, '0'),
    (key) => ({ labelAr: `الساعة ${key}:00 UTC`, labelEn: `${key}:00 UTC` }),
    minSample
  ).sort((a, b) => Number(a.key) - Number(b.key));

  const byBtcRegime = groupAndCompute(
    allRecords,
    (r) => r.context.btcRegime || 'unknown',
    (key) => BTC_REGIME_LABELS[key] || BTC_REGIME_LABELS.unknown,
    minSample
  );

  const exitReasonsOrder: TrainingExitReason[] = [
    'target',
    'stop',
    'stagnant',
    'reversal',
    'manual',
  ];
  const exitReasons = exitReasonsOrder
    .map((reason) => {
      const count = closed.filter((r) => r.exitReason === reason).length;
      const labels = TRAINING_EXIT_REASON_LABELS[reason];
      return {
        reason,
        labelAr: labels.labelAr,
        labelEn: labels.labelEn,
        count,
        pct: closed.length > 0 ? Number(((count / closed.length) * 100).toFixed(1)) : 0,
      };
    })
    .filter((item) => item.count > 0);

  const sortedByPnl = [...closed].sort((a, b) => b.netPnlPct - a.netPnlPct);

  return {
    generatedAt: nowMs,
    minRecommendedSample: minSample,
    totalRecords: allRecords.length,
    closedRecords: closed.length,
    overall: computePerformanceMetrics(
      allRecords,
      {
        key: 'overall',
        labelAr: 'إجمالي السجلات المحددة',
        labelEn: 'Selected Records Total',
      },
      minSample
    ),
    byEnvironment,
    byStrategy,
    bySource,
    bySymbol,
    byTimeframe,
    byHourUtc,
    byBtcRegime,
    heatmap: buildDayHourHeatmap(allRecords),
    pnlDistribution: buildPnlDistribution(allRecords),
    exitReasons,
    equityCurve: buildEquityCurve(allRecords),
    lossDiagnostics: diagnoseLosses(allRecords),
    lossConditionCorrelations: analyzeLossConditionCorrelations(allRecords),
    winnerVsLoserFeatures: compareWinnersVsLosers(allRecords),
    degradationAlerts: detectPerformanceDegradation(allRecords, nowMs),
    bestTrades: sortedByPnl.slice(0, 10),
    worstTrades: [...sortedByPnl].reverse().slice(0, 10),
  };
}
