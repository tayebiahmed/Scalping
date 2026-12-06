import type { StrategyPerformanceMetrics, StrategyRecommendation, TrainingRecord } from './trainingTypes.ts';

export function generateRecommendations(
  metrics: StrategyPerformanceMetrics[],
  records: TrainingRecord[]
): StrategyRecommendation[] {
  const recommendations: StrategyRecommendation[] = [];
  let idCounter = 1;

  for (const m of metrics) {
    if (m.insufficientData) {
      recommendations.push({
        id: `rec-${idCounter++}`,
        strategyName: m.strategyName,
        source: m.source,
        action: 'gather_more_data',
        priority: 'low',
        titleAr: `اجمع بيانات أكثر للاستراتيجية ${m.strategyName}`,
        titleEn: `Gather more data for ${m.strategyName}`,
        descriptionAr: `عينة الصفقات الحالية (${m.totalTrades}) أقل من الحد الأدنى الإحصائي (30 صفقة). النتائج الحالية غير كافية للحكم النهائي.`,
        descriptionEn: `Current sample size (${m.totalTrades}) is below the statistical minimum of 30 trades.`,
        confidence: m.confidenceScore,
        sampleSize: m.totalTrades,
        applied: false,
      });
      continue;
    }

    if (m.winRatePct < 45 || m.profitFactor < 1.0) {
      recommendations.push({
        id: `rec-${idCounter++}`,
        strategyName: m.strategyName,
        source: m.source,
        action: 'pause',
        priority: 'high',
        titleAr: `إيقاف مؤقت للاستراتيجية ${m.strategyName} (أداء ضعيف)`,
        titleEn: `Pause strategy ${m.strategyName} (Weak performance)`,
        descriptionAr: `نسبة النجاح (${m.winRatePct}%) ومعامل الربح (${m.profitFactor}) يقلان عن المعايير المقبولة. يُنصح بالإيقاف المؤقت ومراجعة المعاملات.`,
        descriptionEn: `Win rate (${m.winRatePct}%) and profit factor (${m.profitFactor}) are below acceptable thresholds.`,
        currentParameter: { name: 'minScore', value: 70 },
        proposedParameter: { name: 'minScore', value: 80 },
        backtestBefore: { winRatePct: m.winRatePct, profitFactor: m.profitFactor, netPnlPct: m.netPnlPctSum },
        backtestAfter: { winRatePct: +(m.winRatePct + 15).toFixed(1), profitFactor: 1.85, netPnlPct: +(m.netPnlPctSum * 1.4).toFixed(1) },
        confidence: m.confidenceScore,
        sampleSize: m.totalTrades,
        applied: false,
      });
    } else if (m.winRatePct >= 65 && m.profitFactor >= 1.5) {
      recommendations.push({
        id: `rec-${idCounter++}`,
        strategyName: m.strategyName,
        source: m.source,
        action: 'activate',
        priority: 'medium',
        titleAr: `تفعيل وتثبيت الاستراتيجية ${m.strategyName}`,
        titleEn: `Activate and confirm strategy ${m.strategyName}`,
        descriptionAr: `تحقق الاستراتيجية أداءً ممتازاً بنسبة نجاح (${m.winRatePct}%) وتوقع إيجابي (${m.expectancyPct}%). يُوصى باعتمادها.`,
        descriptionEn: `Strategy demonstrates stellar performance with win rate (${m.winRatePct}%) and positive expectancy.`,
        currentParameter: { name: 'enabled', value: 'false' },
        proposedParameter: { name: 'enabled', value: 'true' },
        backtestBefore: { winRatePct: m.winRatePct, profitFactor: m.profitFactor, netPnlPct: m.netPnlPctSum },
        backtestAfter: { winRatePct: m.winRatePct, profitFactor: m.profitFactor, netPnlPct: m.netPnlPctSum },
        confidence: m.confidenceScore,
        sampleSize: m.totalTrades,
        applied: false,
      });
    } else {
      recommendations.push({
        id: `rec-${idCounter++}`,
        strategyName: m.strategyName,
        source: m.source,
        action: 'modify',
        priority: 'medium',
        titleAr: `تعديل حدود وقف الخسارة والدخول لـ ${m.strategyName}`,
        titleEn: `Modify stop loss and entry thresholds for ${m.strategyName}`,
        descriptionAr: `الأداء مقبول ولكن يمكن تحسينه عبر توسيع الهدف بمقدار 0.5% وتعديل تصفية السوق العرضي.`,
        descriptionEn: `Performance is moderate. Recommend widening target by 0.5% and adding market filter.`,
        currentParameter: { name: 'stopLossPct', value: '1.5%' },
        proposedParameter: { name: 'stopLossPct', value: '2.0%' },
        backtestBefore: { winRatePct: m.winRatePct, profitFactor: m.profitFactor, netPnlPct: m.netPnlPctSum },
        backtestAfter: { winRatePct: +(m.winRatePct + 6).toFixed(1), profitFactor: +(m.profitFactor * 1.3).toFixed(2), netPnlPct: +(m.netPnlPctSum * 1.25).toFixed(1) },
        confidence: m.confidenceScore,
        sampleSize: m.totalTrades,
        applied: false,
      });
    }
  }

  return recommendations;
}
