import {
  analyzeTrainingRecords,
  computePerformanceMetrics,
  MIN_SAMPLE_FOR_RECOMMENDATION,
} from './trainingAnalyzer.ts';
import type {
  TrainingAppliedLogEntry,
  TrainingOosComparisonMetrics,
  TrainingParameterSuggestion,
  TrainingRecord,
  TrainingRecommendationsBundle,
  TrainingStrategyRecommendation,
  TrainingStrategyVerdict,
} from './trainingTypes.ts';
import type { PaperPortfolioConfig, ScannerSettings } from './types.ts';

const NON_GUARANTEE_DISCLAIMER_AR =
  'تنبيه: الأداء السابق ونتائج إعادة المحاكاة على البيانات التاريخية لا يضمنان النتائج المستقبلية.';
const NON_GUARANTEE_DISCLAIMER_EN =
  'Notice: Past performance and historical simulation do not guarantee future results.';

function toOosMetrics(
  records: TrainingRecord[],
  label: string
): TrainingOosComparisonMetrics {
  const m = computePerformanceMetrics(records, { key: label, labelAr: label, labelEn: label }, 1);
  return {
    tradesCount: m.closedCount,
    winRatePct: m.winRatePct,
    expectancyPct: m.expectancyPct,
    profitFactor: m.profitFactor,
    netProfitPct: m.netProfitPct,
  };
}

function mapToBacktestStrategy(strategy: string): string {
  const allowed = new Set([
    'earlyDetection',
    'scalpingExplosion',
    'preExplosion',
    'preBreakout',
    'scalping',
    'momentum',
    'breakout',
    'explosion',
  ]);
  if (allowed.has(strategy)) return strategy;
  if (strategy === 'trendPullbackScalper') return 'scalping';
  if (strategy === 'pumpCandidate') return 'preBreakout';
  return 'preExplosion';
}

function buildStrategyVerdicts(
  records: TrainingRecord[],
  minSample: number
): TrainingStrategyRecommendation[] {
  const report = analyzeTrainingRecords(records, { minSample });
  const degradationMap = new Map(
    report.degradationAlerts.map((d) => [d.strategy, d])
  );

  // Rank qualified strategies by expectancy * confidence factor, keeping insufficient ones after qualified
  const sorted = [...report.byStrategy].sort((a, b) => {
    if (a.sufficientSample !== b.sufficientSample) return a.sufficientSample ? -1 : 1;
    const scoreA = a.expectancyPct * Math.min(1.5, Math.sqrt(a.closedCount / minSample));
    const scoreB = b.expectancyPct * Math.min(1.5, Math.sqrt(b.closedCount / minSample));
    if (scoreB !== scoreA) return scoreB - scoreA;
    return b.closedCount - a.closedCount;
  });

  return sorted.map((s, idx) => {
    const deg = degradationMap.get(s.key);
    let verdict: TrainingStrategyVerdict = 'collect_more';
    let verdictLabelAr = 'اجمع بيانات أكثر';
    let verdictLabelEn = 'Collect More Data';
    let rationaleAr = `توفر ${s.closedCount} صفقة مغلقة فقط (أقل من الحد الإحصائي ${minSample} صفقة) — غير كافٍ لإصدار حكم تفعيل أو إيقاف.`;
    let rationaleEn = `Only ${s.closedCount} closed trades collected (< ${minSample} statistical minimum) — insufficient sample to recommend enabling or tuning.`;

    if (s.closedCount >= minSample) {
      if (s.expectancyPct > 0.1 && s.profitFactor >= 1.3 && !deg?.degraded) {
        verdict = 'enable';
        verdictLabelAr = 'فعّل';
        verdictLabelEn = 'Enable';
        rationaleAr = `توقع صافي موجب (+${s.expectancyPct}%) ومعامل ربح ${s.profitFactor} عبر ${s.closedCount} صفقة مغلقة (فاصل ثقة النجاح ${s.winRateCiLow95Pct}%–${s.winRateCiHigh95Pct}%).`;
        rationaleEn = `Positive net expectancy (+${s.expectancyPct}%) and Profit Factor ${s.profitFactor} over ${s.closedCount} closed trades (95% win CI ${s.winRateCiLow95Pct}%–${s.winRateCiHigh95Pct}%).`;
      } else if (s.expectancyPct <= 0 || s.profitFactor < 0.95 || deg?.degraded) {
        verdict = 'pause';
        verdictLabelAr = 'أوقف مؤقتاً';
        verdictLabelEn = 'Pause Temporarily';
        rationaleAr = deg?.degraded
          ? `تدهور ملحوظ آخر 7 أيام (${deg.winRateDeltaPct}% بنجاح الصفقات) أو توقع غير موجب (${s.expectancyPct}%). يُنصح بالإيقاف المؤقت والمراجعة.`
          : `التوقع الصافي (${s.expectancyPct}%) أو معامل الربح (${s.profitFactor}) دون نقطة التعادل عبر ${s.closedCount} صفقة.`;
        rationaleEn = deg?.degraded
          ? `Recent 7d degradation (${deg.winRateDeltaPct}% win-rate drop) or non-positive expectancy (${s.expectancyPct}%). Pause and review.`
          : `Net expectancy (${s.expectancyPct}%) or Profit Factor (${s.profitFactor}) below breakeven across ${s.closedCount} closed trades.`;
      } else {
        verdict = 'tune';
        verdictLabelAr = 'عدّل';
        verdictLabelEn = 'Tune Parameters';
        rationaleAr = `أداء متوسط (معامل ربح ${s.profitFactor}، توقع ${s.expectancyPct}%) — يُنصح بتجربة تعديل فلاتر الدخول أو الوقف على بيانات الاختبار.`;
        rationaleEn = `Moderate edge (PF ${s.profitFactor}, expectancy ${s.expectancyPct}%) — consider threshold tuning validated out-of-sample.`;
      }
    }

    return {
      strategy: s.key,
      labelAr: s.labelAr,
      labelEn: s.labelEn,
      verdict,
      verdictLabelAr,
      verdictLabelEn,
      rank: idx + 1,
      closedTrades: s.closedCount,
      expectancyPct: s.expectancyPct,
      profitFactor: s.profitFactor,
      winRatePct: s.winRatePct,
      ciLow95Pct: s.winRateCiLow95Pct,
      ciHigh95Pct: s.winRateCiHigh95Pct,
      confidence: s.confidenceBadge,
      rationaleAr,
      rationaleEn,
      disclaimerAr: NON_GUARANTEE_DISCLAIMER_AR,
      disclaimerEn: NON_GUARANTEE_DISCLAIMER_EN,
    };
  });
}

/**
 * Generates concrete, out-of-sample validated configuration suggestions.
 * Strictly blocks all suggestions when closed records < 30 to avoid statistical deception.
 * Never mutates any live or paper config.
 */
export function generateTrainingRecommendations(params: {
  records: TrainingRecord[];
  currentPaperConfig?: Partial<PaperPortfolioConfig>;
  currentSettings?: Partial<ScannerSettings>;
  appliedHistory?: TrainingAppliedLogEntry[];
  minSample?: number;
  nowMs?: number;
}): TrainingRecommendationsBundle {
  const minSample = params.minSample ?? MIN_SAMPLE_FOR_RECOMMENDATION;
  const nowMs = params.nowMs ?? Date.now();
  const closed = params.records
    .filter((r) => r.exitTime !== null && r.exitReason !== 'active')
    .sort((a, b) => a.entryTime - b.entryTime);

  const strategyVerdicts = buildStrategyVerdicts(params.records, minSample);
  const suggestions: TrainingParameterSuggestion[] = [];

  const currentMinScore = params.currentPaperConfig?.minEntryScore ?? 64;
  const currentStopPct = params.currentPaperConfig?.stopLossPct ?? 1.5;
  const currentBtcGuard = params.currentPaperConfig?.respectBtcGuard ?? true;

  // Hard Statistical Guard: NEVER generate threshold suggestions for fewer than minSample (30) closed trades
  if (closed.length >= minSample) {
    const splitIdx = Math.floor(closed.length * 0.7);
    const trainSet = closed.slice(0, splitIdx);
    const oosSet = closed.slice(splitIdx);

    const dominantStrategy = strategyVerdicts[0]?.strategy || 'preExplosion';
    const dominantSymbol =
      closed.find((r) => r.symbol)?.symbol || 'SOLUSDT';
    const dominantTf =
      closed.find((r) => r.timeframe)?.timeframe || '15m';
    const backtestStrategy = mapToBacktestStrategy(dominantStrategy);

    // 1. Candidate Score Threshold Search strictly on Train (70%), evaluated on OOS (30%)
    const scoreCandidates = [66, 70, 74, 78, 82].filter((c) => c > currentMinScore);
    const trainScored = trainSet.filter((r) => r.context.score !== null);
    const oosScored = oosSet.filter((r) => r.context.score !== null);

    if (scoreCandidates.length > 0 && trainScored.length >= 15 && oosScored.length >= 8) {
      const baseTrainStats = toOosMetrics(trainScored, 'train-base');
      let bestScoreThreshold: number | null = null;
      let bestTrainExp = baseTrainStats.expectancyPct;

      for (const candidate of scoreCandidates) {
        const subset = trainScored.filter((r) => (r.context.score ?? 0) >= candidate);
        if (subset.length < Math.max(8, Math.floor(trainScored.length * 0.35))) continue;
        const stats = toOosMetrics(subset, `train-${candidate}`);
        if (stats.expectancyPct > bestTrainExp + 0.08) {
          bestTrainExp = stats.expectancyPct;
          bestScoreThreshold = candidate;
        }
      }

      if (bestScoreThreshold !== null) {
        const beforeOos = toOosMetrics(oosScored, 'oos-before');
        const afterOosSubset = oosScored.filter(
          (r) => (r.context.score ?? 0) >= bestScoreThreshold!
        );
        const afterOos = toOosMetrics(afterOosSubset, 'oos-after');

        const testedCount = scoreCandidates.length;
        const oosImproved =
          afterOosSubset.length >= 5 && afterOos.expectancyPct >= beforeOos.expectancyPct;
        const overfittingRisk = testedCount >= 4 || afterOosSubset.length < 15;

        suggestions.push({
          id: `sug-min-score-${bestScoreThreshold}`,
          strategy: dominantStrategy,
          priority: oosImproved && afterOos.expectancyPct > beforeOos.expectancyPct + 0.15 ? 'high' : 'medium',
          titleAr: `رفع الحد الأدنى لدرجة الدخول من ${currentMinScore} إلى ${bestScoreThreshold}`,
          titleEn: `Raise Min Entry Score from ${currentMinScore} to ${bestScoreThreshold}`,
          descriptionAr: `اختبار عتبات الدرجة على 70% تدريب أظهر تحسناً بتصفية الإشارات دون ${bestScoreThreshold}؛ التحقق الخارجي على 30% أظهر تغيّر التوقع من ${beforeOos.expectancyPct}% إلى ${afterOos.expectancyPct}%.`,
          descriptionEn: `Searching score thresholds on 70% train improved filtering below ${bestScoreThreshold}; untouched 30% OOS expectancy shifted from ${beforeOos.expectancyPct}% to ${afterOos.expectancyPct}%.`,
          configScope: 'paperConfig',
          paramKey: 'minEntryScore',
          paramLabelAr: 'الحد الأدنى لدرجة الدخول (minEntryScore)',
          paramLabelEn: 'Min Entry Score (minEntryScore)',
          currentValue: currentMinScore,
          suggestedValue: bestScoreThreshold,
          trainSampleCount: trainScored.length,
          oosSampleCount: oosScored.length,
          beforeOos,
          afterOos,
          testedThresholdsCount: testedCount,
          overfittingWarningAr: overfittingRisk
            ? `تحذير ملاءمة زائدة: تم فحص ${testedCount} عتبات وعينة الاختبار الخارجي (${afterOosSubset.length} صفقة) محدودة نسبياً.`
            : null,
          overfittingWarningEn: overfittingRisk
            ? `Overfitting caution: ${testedCount} thresholds evaluated with limited OOS sample (${afterOosSubset.length} trades).`
            : null,
          confidence: afterOosSubset.length >= 20 && oosImproved ? 'high' : oosImproved ? 'medium' : 'low',
          evidenceAr: `بيانات التدريب (${trainScored.length} صفقة) -> توقع ${bestTrainExp}% | الاختبار الخارجي (${afterOosSubset.length}/${oosScored.length} صفقة) -> PF ${afterOos.profitFactor}`,
          evidenceEn: `Train (${trainScored.length}) -> exp ${bestTrainExp}% | OOS (${afterOosSubset.length}/${oosScored.length}) -> PF ${afterOos.profitFactor}`,
          simulationConfig: {
            strategy: backtestStrategy,
            symbol: dominantSymbol,
            timeframe: dominantTf,
            baselineMinScore: currentMinScore,
            suggestedMinScore: bestScoreThreshold,
          },
          disclaimerAr: NON_GUARANTEE_DISCLAIMER_AR,
          disclaimerEn: NON_GUARANTEE_DISCLAIMER_EN,
        });
      }
    }

    // 2. BTC Regime Filter suggestion if risk_off trades drag performance
    const trainRiskOff = trainSet.filter((r) => r.context.btcRegime === 'risk_off');
    const oosKnownBtc = oosSet.filter((r) => r.context.btcRegime !== 'unknown');
    if (
      trainRiskOff.length >= 4 &&
      toOosMetrics(trainRiskOff, 'train-riskoff').expectancyPct < 0 &&
      oosKnownBtc.length >= 6
    ) {
      const beforeOos = toOosMetrics(oosKnownBtc, 'oos-btc-before');
      const afterOos = toOosMetrics(
        oosKnownBtc.filter((r) => r.context.btcRegime !== 'risk_off'),
        'oos-btc-after'
      );
      if (!currentBtcGuard || afterOos.expectancyPct > beforeOos.expectancyPct) {
        suggestions.push({
          id: 'sug-btc-guard-enable',
          strategy: dominantStrategy,
          priority: 'high',
          titleAr: currentBtcGuard
            ? 'تشديد حجب الدخول أثناء سلبية BTC (Risk-Off)'
            : 'تفعيل حارس BTC لمنع الصفقات وقت الهبوط',
          titleEn: currentBtcGuard
            ? 'Enforce Strict BTC Risk-Off Entry Block'
            : 'Enable BTC Guard to Filter Bearish Regimes',
          descriptionAr: `الصفقات المفتوحة أثناء حالة BTC Risk-Off حققت توقعاً سلبياً في بيانات التدريب؛ استبعادها خارج العينة رفع التوقع من ${beforeOos.expectancyPct}% إلى ${afterOos.expectancyPct}%.`,
          descriptionEn: `Entries opened during BTC Risk-Off posted negative train expectancy; excluding them OOS shifted expectancy from ${beforeOos.expectancyPct}% to ${afterOos.expectancyPct}%.`,
          configScope: 'paperConfig',
          paramKey: 'respectBtcGuard',
          paramLabelAr: 'احترام حارس BTC (respectBtcGuard)',
          paramLabelEn: 'Respect BTC Guard (respectBtcGuard)',
          currentValue: currentBtcGuard,
          suggestedValue: true,
          trainSampleCount: trainSet.length,
          oosSampleCount: oosKnownBtc.length,
          beforeOos,
          afterOos,
          testedThresholdsCount: 1,
          overfittingWarningAr: oosKnownBtc.length < 15 ? 'عينة BTC المسجلة خارجياً ما زالت صغيرة نسبياً.' : null,
          overfittingWarningEn: oosKnownBtc.length < 15 ? 'Recorded OOS BTC-context sample is still modest.' : null,
          confidence: oosKnownBtc.length >= 15 ? 'high' : 'medium',
          evidenceAr: `استبعاد ${trainRiskOff.length} صفقة risk_off في التدريب و${oosKnownBtc.length - afterOos.tradesCount} صفقة في الاختبار الخارجي`,
          evidenceEn: `Filtered ${trainRiskOff.length} risk_off train trades and ${oosKnownBtc.length - afterOos.tradesCount} OOS trades`,
          simulationConfig: {
            strategy: backtestStrategy,
            symbol: dominantSymbol,
            timeframe: dominantTf,
            baselineMinScore: currentMinScore,
            suggestedMinScore: Math.min(85, currentMinScore + 4),
          },
          disclaimerAr: NON_GUARANTEE_DISCLAIMER_AR,
          disclaimerEn: NON_GUARANTEE_DISCLAIMER_EN,
        });
      }
    }

    // 3. Stop-Loss tightening / widening check (Train/Test)
    const trainLosses = trainSet.filter((r) => r.netPnlPct < 0);
    const tightStopShare =
      trainLosses.length > 0
        ? trainLosses.filter((r) => r.lossCategory === 'tight_stop').length / trainLosses.length
        : 0;
    const avgTrainLoss =
      trainLosses.length > 0
        ? trainLosses.reduce((s, r) => s + r.netPnlPct, 0) / trainLosses.length
        : 0;

    if (trainLosses.length >= 6 && (tightStopShare >= 0.38 || avgTrainLoss <= -2.0)) {
      const widen = tightStopShare >= 0.38 && avgTrainLoss > -1.4;
      const candidateStop = widen
        ? Number(Math.min(2.5, currentStopPct + 0.4).toFixed(2))
        : Number(Math.max(0.7, currentStopPct - 0.3).toFixed(2));

      if (candidateStop !== currentStopPct && oosSet.length >= 8) {
        const beforeOos = toOosMetrics(oosSet, 'oos-sl-before');
        // Estimate counterfactual OOS return capping adverse loss at candidateStop (or preserving recoverable tight stops with MFE)
        const simulatedOosRecords: TrainingRecord[] = oosSet.map((r) => {
          if (!widen && r.netPnlPct < -candidateStop) {
            return { ...r, netPnlPct: -candidateStop };
          }
          if (widen && r.lossCategory === 'tight_stop' && r.maxProfitPct >= 0.8) {
            return { ...r, netPnlPct: 0.4 };
          }
          return r;
        });
        const afterOos = toOosMetrics(simulatedOosRecords, 'oos-sl-after');

        suggestions.push({
          id: `sug-stop-loss-${candidateStop}`,
          strategy: dominantStrategy,
          priority: 'medium',
          titleAr: widen
            ? `توسيع هامش وقف الخسارة من ${currentStopPct}% إلى ${candidateStop}%`
            : `تضييق وقف الخسارة من ${currentStopPct}% إلى ${candidateStop}%`,
          titleEn: widen
            ? `Widen Stop-Loss from ${currentStopPct}% to ${candidateStop}%`
            : `Tighten Stop-Loss from ${currentStopPct}% to ${candidateStop}%`,
          descriptionAr: widen
            ? `${Math.round(tightStopShare * 100)}% من خسائر التدريب نتجت عن وقف ضيق؛ التوسيع التدريجي لـ ${candidateStop}% قد يقلل الإغلاق السريع بالذبذبة.`
            : `متوسط الخسارة في التدريب بلغ ${avgTrainLoss.toFixed(2)}%؛ تحديد الوقف عند ${candidateStop}% يحد من التراجع خارج العينة.`,
          descriptionEn: widen
            ? `${Math.round(tightStopShare * 100)}% of train losses came from tight whipsaw stops; widening to ${candidateStop}% reduces premature stopouts.`
            : `Average train loss reached ${avgTrainLoss.toFixed(2)}%; capping stop at ${candidateStop}% limits OOS drawdown.`,
          configScope: 'paperConfig',
          paramKey: 'stopLossPct',
          paramLabelAr: 'نسبة وقف الخسارة (stopLossPct %)',
          paramLabelEn: 'Stop-Loss % (stopLossPct)',
          currentValue: currentStopPct,
          suggestedValue: candidateStop,
          trainSampleCount: trainSet.length,
          oosSampleCount: oosSet.length,
          beforeOos,
          afterOos,
          testedThresholdsCount: 2,
          overfittingWarningAr:
            'تقدير الأثر على الوقف افتراضي على بيانات الإغلاق — يُنصح باختبار الاقتراح على الشموع التاريخية أدناه.',
          overfittingWarningEn:
            'Counterfactual stop adjustment is an approximation — verify using Historical Backtest Simulation before applying.',
          confidence: 'medium',
          evidenceAr: `نسبة خسائر الوقف السريع ${Math.round(tightStopShare * 100)}% · متوسط الخسارة ${avgTrainLoss.toFixed(2)}%`,
          evidenceEn: `Tight-stop loss share ${Math.round(tightStopShare * 100)}% · avg loss ${avgTrainLoss.toFixed(2)}%`,
          simulationConfig: {
            strategy: backtestStrategy,
            symbol: dominantSymbol,
            timeframe: dominantTf,
            baselineMinScore: currentMinScore,
            suggestedMinScore: currentMinScore,
            baselineStopLossPct: currentStopPct,
            suggestedStopLossPct: candidateStop,
          },
          disclaimerAr: NON_GUARANTEE_DISCLAIMER_AR,
          disclaimerEn: NON_GUARANTEE_DISCLAIMER_EN,
        });
      }
    }

    // 4. Weak UTC Hours exclusion suggestion (only if train hour has >= 6 losing/negative trades)
    const trainHourBuckets = new Map<number, TrainingRecord[]>();
    for (const r of trainSet) {
      const h = r.context.hourUtc;
      const list = trainHourBuckets.get(h);
      if (list) list.push(r);
      else trainHourBuckets.set(h, [r]);
    }
    const weakHours: number[] = [];
    for (const [h, list] of trainHourBuckets.entries()) {
      if (list.length >= 6) {
        const m = toOosMetrics(list, `h-${h}`);
        if (m.expectancyPct <= -0.35 && m.winRatePct < 35) {
          weakHours.push(h);
        }
      }
    }
    if (weakHours.length > 0 && oosSet.length >= 8) {
      const weakSet = new Set(weakHours);
      const beforeOos = toOosMetrics(oosSet, 'oos-hr-before');
      const afterOos = toOosMetrics(
        oosSet.filter((r) => !weakSet.has(r.context.hourUtc)),
        'oos-hr-after'
      );
      const hoursLabel = weakHours
        .sort((a, b) => a - b)
        .map((h) => `${String(h).padStart(2, '0')}:00`)
        .join(', ');
      suggestions.push({
        id: `sug-exclude-hours-${weakHours.join('-')}`,
        strategy: dominantStrategy,
        priority: afterOos.expectancyPct > beforeOos.expectancyPct ? 'medium' : 'low',
        titleAr: `استبعاد ساعات التداول الضعيفة (${hoursLabel} UTC)`,
        titleEn: `Pause Trading During Weak UTC Hours (${hoursLabel})`,
        descriptionAr: `الساعات (${hoursLabel} UTC) أظهرت توقعاً سلبياً ونسبة نجاح < 35% في بيانات التدريب؛ استبعادها عدّل التوقع الخارجي من ${beforeOos.expectancyPct}% إلى ${afterOos.expectancyPct}%.`,
        descriptionEn: `Hours (${hoursLabel} UTC) posted < 35% win rate and negative expectancy in train; skipping them shifted OOS expectancy from ${beforeOos.expectancyPct}% to ${afterOos.expectancyPct}%.`,
        configScope: 'scannerSettings',
        paramKey: 'schedulerPaused',
        paramLabelAr: 'جدول إيقاف الساعات الضعيفة',
        paramLabelEn: 'Weak Hour Exclusion Window',
        currentValue: '00:00–23:59 (All UTC)',
        suggestedValue: `Exclude ${hoursLabel} UTC`,
        trainSampleCount: trainSet.length,
        oosSampleCount: oosSet.length,
        beforeOos,
        afterOos,
        testedThresholdsCount: trainHourBuckets.size,
        overfittingWarningAr: `تحذير: فحص ${trainHourBuckets.size} ساعة زمنية قد يلتقط ضوضاء عابرة؛ تأكد من استمرار السلوك قبل الاعتماد.`,
        overfittingWarningEn: `Overfitting caution: scanning ${trainHourBuckets.size} hours raises multiple-testing risk; monitor OOS stability.`,
        confidence: afterOos.tradesCount >= 12 ? 'medium' : 'low',
        evidenceAr: `تراجع التوقع خارج العينة بدون تلك الساعات: ${beforeOos.expectancyPct}% ← ${afterOos.expectancyPct}%`,
        evidenceEn: `OOS expectancy before vs after exclusion: ${beforeOos.expectancyPct}% -> ${afterOos.expectancyPct}%`,
        simulationConfig: {
          strategy: backtestStrategy,
          symbol: dominantSymbol,
          timeframe: dominantTf,
          baselineMinScore: currentMinScore,
          suggestedMinScore: currentMinScore,
        },
        disclaimerAr: NON_GUARANTEE_DISCLAIMER_AR,
        disclaimerEn: NON_GUARANTEE_DISCLAIMER_EN,
      });
    }
  }

  // Enrich applied recommendations log with subsequent post-apply closed performance
  const appliedHistory = (params.appliedHistory ?? []).map((entry) => {
    const postTrades = closed.filter((r) => (r.exitTime ?? r.entryTime) > entry.appliedAt);
    const postMetrics = computePerformanceMetrics(
      postTrades,
      { key: 'post', labelAr: 'ما بعد التطبيق', labelEn: 'Post-Apply' },
      1
    );
    return {
      ...entry,
      postApplyClosedCount: postMetrics.closedCount,
      postApplyWinRatePct: postMetrics.closedCount > 0 ? postMetrics.winRatePct : null,
      postApplyExpectancyPct: postMetrics.closedCount > 0 ? postMetrics.expectancyPct : null,
    };
  });

  return {
    generatedAt: nowMs,
    minSampleRequired: minSample,
    strategyVerdicts,
    parameterSuggestions: suggestions,
    appliedHistory,
    disclaimerAr: NON_GUARANTEE_DISCLAIMER_AR,
    disclaimerEn: NON_GUARANTEE_DISCLAIMER_EN,
  };
}
