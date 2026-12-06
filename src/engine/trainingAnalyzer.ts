import type {
  LossCategory,
  LossDiagnosisSummary,
  StrategyPerformanceMetrics,
  TrainingRecord,
  TrainingSummaryReport,
} from './trainingTypes.ts';
import { generateRecommendations } from './trainingRecommender.ts';

export function analyzeTrainingRecords(records: TrainingRecord[]): TrainingSummaryReport {
  const testnetCount = records.filter((r) => r.environment === 'testnet').length;
  const paperCount = records.filter((r) => r.environment === 'paper').length;
  const realCount = records.filter((r) => r.environment === 'real').length;

  // Group by strategyName + source + timeframe
  const groupMap = new Map<string, TrainingRecord[]>();
  for (const r of records) {
    const key = `${r.strategyName}__${r.source}__${r.timeframe}`;
    const list = groupMap.get(key) || [];
    list.push(r);
    groupMap.set(key, list);
  }

  const metrics: StrategyPerformanceMetrics[] = [];

  for (const [, group] of groupMap.entries()) {
    if (group.length === 0) continue;
    const first = group[0];
    const totalTrades = group.length;
    const wins = group.filter((r) => r.netPnlPct > 0);
    const losses = group.filter((r) => r.netPnlPct <= 0);
    const winCount = wins.length;
    const lossCount = losses.length;
    const winRatePct = +((winCount / totalTrades) * 100).toFixed(2);

    const netPnlPctSum = +group.reduce((acc, r) => acc + r.netPnlPct, 0).toFixed(2);
    const avgPnlPct = +(netPnlPctSum / totalTrades).toFixed(2);

    const grossWins = wins.reduce((acc, r) => acc + r.netPnlPct, 0);
    const grossLosses = Math.abs(losses.reduce((acc, r) => acc + r.netPnlPct, 0));
    const profitFactor = grossLosses === 0 ? (grossWins > 0 ? 99.0 : 1.0) : +(grossWins / grossLosses).toFixed(2);

    const avgWin = winCount > 0 ? grossWins / winCount : 0;
    const avgLoss = lossCount > 0 ? grossLosses / lossCount : 0;
    const expectancyPct = +((winRatePct / 100) * avgWin - ((100 - winRatePct) / 100) * avgLoss).toFixed(2);

    const maxDrawdownPct = +Math.max(...group.map((r) => r.maxDrawdownPct), 0).toFixed(2);
    const avgDurationMinutes = Math.round(group.reduce((acc, r) => acc + r.durationMinutes, 0) / totalTrades);

    const targetHits = group.filter((r) => r.exitReason === 'target').length;
    const targetHitRatePct = +((targetHits / totalTrades) * 100).toFixed(2);

    const insufficientData = totalTrades < 30;
    const confidenceScore = Math.min(100, Math.round((totalTrades / 50) * 100 * (winRatePct / 100)));

    // 95% Confidence Interval for win rate
    const p = winRatePct / 100;
    const se = Math.sqrt((p * (1 - p)) / Math.max(1, totalTrades));
    const ciLow = +Math.max(0, (p - 1.96 * se) * 100).toFixed(1);
    const ciHigh = +Math.min(100, (p + 1.96 * se) * 100).toFixed(1);

    metrics.push({
      strategyName: first.strategyName,
      source: first.source,
      environment: first.environment,
      timeframe: first.timeframe,
      totalTrades,
      winCount,
      lossCount,
      winRatePct,
      netPnlPctSum,
      avgPnlPct,
      profitFactor,
      expectancyPct,
      maxDrawdownPct,
      avgDurationMinutes,
      targetHitRatePct,
      confidenceScore,
      insufficientData,
      confidenceInterval95: [ciLow, ciHigh],
    });
  }

  // Loss Diagnoses
  const lossRecords = records.filter((r) => r.netPnlPct <= 0);
  const lossCatMap = new Map<LossCategory, TrainingRecord[]>();
  for (const r of lossRecords) {
    const cat = r.lossCategory || 'unknown';
    const list = lossCatMap.get(cat) || [];
    list.push(r);
    lossCatMap.set(cat, list);
  }

  const lossDiagnoses: LossDiagnosisSummary[] = [];
  for (const [cat, list] of lossCatMap.entries()) {
    const count = list.length;
    const percentage = lossRecords.length > 0 ? +((count / lossRecords.length) * 100).toFixed(1) : 0;
    const avgLossPct = +(list.reduce((acc, r) => acc + r.netPnlPct, 0) / Math.max(1, count)).toFixed(2);
    lossDiagnoses.push({
      category: cat,
      count,
      percentage,
      avgLossPct,
      commonCondition: getCommonConditionForLoss(cat),
    });
  }

  lossDiagnoses.sort((a, b) => b.count - a.count);

  const overallWins = records.filter((r) => r.netPnlPct > 0).length;
  const overallWinRatePct = records.length > 0 ? +((overallWins / records.length) * 100).toFixed(2) : 0;
  const grossW = records.filter((r) => r.netPnlPct > 0).reduce((acc, r) => acc + r.netPnlPct, 0);
  const grossL = Math.abs(records.filter((r) => r.netPnlPct <= 0).reduce((acc, r) => acc + r.netPnlPct, 0));
  const overallProfitFactor = grossL === 0 ? (grossW > 0 ? 99.0 : 1.0) : +(grossW / grossL).toFixed(2);
  const netPnlSumPct = +records.reduce((acc, r) => acc + r.netPnlPct, 0).toFixed(2);

  const recommendations = generateRecommendations(metrics, records);

  return {
    totalRecords: records.length,
    testnetRecordsCount: testnetCount,
    paperRecordsCount: paperCount,
    realRecordsCount: realCount,
    overallWinRatePct,
    overallProfitFactor,
    netPnlSumPct,
    metrics,
    lossDiagnoses,
    recommendations,
    generatedAt: Date.now(),
  };
}

function getCommonConditionForLoss(category: LossCategory): string {
  switch (category) {
    case 'late_entry':
      return 'Dخول متأخر بعد ارتفاع حاد (Chasing Pumps)';
    case 'tight_stop':
      return 'وقف خسارة ضيق جداً تم ضربه بالمرتدات الطبيعية';
    case 'false_breakout':
      return 'اختراق وهمي لمقاومة رئيسية بدون حجم كافٍ';
    case 'poor_liquidity':
      return 'انخفاض السيولة واتساع الفارق السعري (Spread)';
    case 'btc_reversal':
      return 'انعكاس مفاجئ في حركة بيتكوين السائدة';
    case 'stagnant_decay':
      return 'جمود السعر وتآكل الربح بسبب الرسوم والوقت';
    default:
      return 'ظروف سوق غير مواتية أو تقلبات حادة';
  }
}
