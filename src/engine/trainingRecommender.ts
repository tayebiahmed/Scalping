import { runBacktest } from './backtest.ts';
import {
  computeMetricsBucket,
  diagnoseLosses,
  evaluateThresholdSplit,
  filterRecordsByEnvironment,
} from './trainingAnalyzer.ts';
import {
  MIN_TRAINING_SAMPLE_SIZE,
  TRAINING_DISCLAIMER_AR,
  TRAINING_DISCLAIMER_EN,
  type AppliedRecommendationImpact,
  type AppliedRecommendationLog,
  type RecommendationOosMetrics,
  type TrainingEnvironment,
  type TrainingRecommendation,
  type TrainingRecord,
  type TrainingSimulationResult,
} from './trainingTypes.ts';
import type {
  BacktestConfig,
  BacktestStrategyId,
  Candle,
  ExplosionConfig,
  PaperPortfolioConfig,
  ScannerSettings,
  Timeframe,
} from './types.ts';

function toBacktestStrategyId(strategyKey: string): BacktestStrategyId {
  const valid: BacktestStrategyId[] = [
    'preExplosion',
    'scalpingExplosion',
    'earlyDetection',
    'preBreakout',
    'explosion',
    'momentum',
    'scalping',
    'breakout',
  ];
  if (valid.includes(strategyKey as BacktestStrategyId)) {
    return strategyKey as BacktestStrategyId;
  }
  return 'scalpingExplosion';
}

function computeConfidenceScore(params: {
  sampleSize: number;
  beforeOos: RecommendationOosMetrics;
  afterOos: RecommendationOosMetrics;
  hasOverfittingWarning: boolean;
}): { pct: number; labelAr: string; labelEn: string } {
  const expGain = params.afterOos.expectancyPct - params.beforeOos.expectancyPct;
  const wrGain = params.afterOos.winRatePct - params.beforeOos.winRatePct;
  let score = 45;
  score += Math.min(25, Math.floor((params.sampleSize - 30) / 3));
  score += Math.min(18, Math.max(0, Math.round(expGain * 14)));
  score += Math.min(10, Math.max(0, Math.round(wrGain * 0.6)));
  if (params.afterOos.sampleCount < 10) score -= 12;
  if (params.hasOverfittingWarning) score -= 15;
  const pct = Math.max(15, Math.min(92, Math.round(score)));
  const labelAr =
    pct >= 72
      ? 'ثقة مرتفعة (تحسن متماسك خارج العيّنة)'
      : pct >= 52
        ? 'ثقة متوسطة (تحتاج متابعة)'
        : 'ثقة محدودة (اختبر تاريخياً أولاً)';
  const labelEn =
    pct >= 72
      ? 'High OOS Confidence'
      : pct >= 52
        ? 'Moderate Confidence'
        : 'Low Confidence — Backtest First';
  return { pct, labelAr, labelEn };
}

function pickRepresentativeSymbolAndTf(
  records: TrainingRecord[]
): { symbol: string; timeframe: Timeframe } {
  const symCounts = new Map<string, number>();
  const tfCounts = new Map<Timeframe, number>();
  for (const r of records) {
    symCounts.set(r.symbol, (symCounts.get(r.symbol) || 0) + 1);
    tfCounts.set(r.timeframe, (tfCounts.get(r.timeframe) || 0) + 1);
  }
  const topSym =
    Array.from(symCounts.entries()).sort((a, b) => b[1] - a[1])[0]?.[0] ||
    'SOLUSDT';
  const topTf =
    Array.from(tfCounts.entries()).sort((a, b) => b[1] - a[1])[0]?.[0] || '15m';
  return { symbol: topSym, timeframe: topTf };
}

function generateForSingleEnvironment(params: {
  records: TrainingRecord[];
  environment: TrainingEnvironment;
  currentPaperConfig: PaperPortfolioConfig;
  currentScannerSettings: ScannerSettings;
  minSampleSize: number;
}): TrainingRecommendation[] {
  const {
    records,
    environment,
    currentPaperConfig,
    currentScannerSettings,
    minSampleSize,
  } = params;

  const envLabelAr =
    environment === 'live_real'
      ? 'الحقيقي (Real)'
      : environment === 'live_testnet'
        ? 'Testnet'
        : environment === 'paper'
          ? 'المحاكاة Paper'
          : 'تتبع الإشارات';

  if (records.length < minSampleSize) {
    return [
      {
        id: `rec-${environment}-collect-more`,
        strategyKey: 'all',
        strategyLabelAr: `كل الاستراتيجيات (${envLabelAr})`,
        strategyLabelEn: `All Strategies (${environment})`,
        environment,
        type: 'collect_more_data',
        priority: 'info',
        titleAr: `اجمع بيانات أكثر في بيئة ${envLabelAr} قبل أي تعديل`,
        titleEn: `Collect more data in ${environment} before tuning`,
        evidenceAr: `يتوفر حالياً ${records.length} صفقة مغلقة فقط في بيئة ${envLabelAr} من أصل ${minSampleSize} صفقة مطلوبة كحد أدنى لمنع التوصيات المضللة.`,
        evidenceEn: `Only ${records.length}/${minSampleSize} closed records collected in ${environment}. Tuning is blocked until sample >= ${minSampleSize}.`,
        currentParamLabel: `${records.length} صفقة`,
        proposedParamLabel: `≥ ${minSampleSize} صفقة`,
        paramKey: 'sampleSize',
        targetArea: 'paper_config',
        beforeOos: null,
        afterOos: null,
        confidencePct: 0,
        confidenceLabelAr: 'غير كافٍ للحكم',
        confidenceLabelEn: 'Insufficient data',
        sampleSize: records.length,
        thresholdsTestedCount: 0,
        overfittingWarningAr: null,
        overfittingWarningEn: null,
        disclaimerAr: TRAINING_DISCLAIMER_AR,
        disclaimerEn: TRAINING_DISCLAIMER_EN,
      },
    ];
  }

  const recommendations: TrainingRecommendation[] = [];
  const currentMinScore = currentPaperConfig.minEntryScore ?? 72;
  const currentSlPct = currentPaperConfig.stopLossPct ?? 1.5;
  const currentTpPct = currentPaperConfig.targetProfitPct ?? 2.0;

  // Group records by strategy where sufficient, plus an overall pass per environment
  const scopes: Array<{
    strategyKey: string;
    labelAr: string;
    labelEn: string;
    subset: TrainingRecord[];
  }> = [];

  const byStrategy = new Map<string, TrainingRecord[]>();
  for (const r of records) {
    byStrategy.set(r.strategyKey, [
      ...(byStrategy.get(r.strategyKey) || []),
      r,
    ]);
  }
  for (const [strategyKey, subset] of byStrategy.entries()) {
    if (subset.length >= minSampleSize) {
      scopes.push({
        strategyKey,
        labelAr: subset[0]?.strategyLabelAr || strategyKey,
        labelEn: subset[0]?.strategyLabelEn || strategyKey,
        subset,
      });
    }
  }
  if (scopes.length === 0) {
    scopes.push({
      strategyKey: 'all',
      labelAr: `المجموعة الموحدة (${envLabelAr})`,
      labelEn: `Aggregate (${environment})`,
      subset: records,
    });
  }

  for (const scope of scopes) {
    const rep = pickRepresentativeSymbolAndTf(scope.subset);
    const btStrategy = toBacktestStrategyId(scope.strategyKey);

    // 1. Entry Score Threshold Optimization (Train/Test Split)
    const scoredSubset = scope.subset.filter(
      (r) => r.entryContext.score !== null && Number.isFinite(r.entryContext.score)
    );
    if (scoredSubset.length >= minSampleSize) {
      const candidates = [70, 74, 76, 78, 80, 82, 85].filter(
        (c) => c > currentMinScore
      );
      const splitRes = evaluateThresholdSplit({
        records: scoredSubset,
        candidates,
        predicate: (r, cutoff) => (r.entryContext.score ?? 0) >= cutoff,
        minSampleSize,
      });

      if (
        splitRes.bestCandidate !== null &&
        splitRes.beforeOos &&
        splitRes.afterOos &&
        splitRes.oosGainPct > 0.05
      ) {
        const conf = computeConfidenceScore({
          sampleSize: scoredSubset.length,
          beforeOos: splitRes.beforeOos,
          afterOos: splitRes.afterOos,
          hasOverfittingWarning: Boolean(splitRes.overfittingWarningAr),
        });
        recommendations.push({
          id: `rec-${environment}-${scope.strategyKey}-minscore-${splitRes.bestCandidate}`,
          strategyKey: scope.strategyKey,
          strategyLabelAr: scope.labelAr,
          strategyLabelEn: scope.labelEn,
          environment,
          type: 'raise_min_score',
          priority: splitRes.oosGainPct >= 0.4 ? 'high' : 'medium',
          titleAr: `رفع حد الدرجة الأدنى للدخول إلى ${splitRes.bestCandidate} (${scope.labelAr})`,
          titleEn: `Raise minimum entry score to ${splitRes.bestCandidate} (${scope.labelEn})`,
          evidenceAr: `الفرز على عيّنة التدريب ثم التحقق على الاختبار الخارجي (${splitRes.afterOos.sampleCount} صفقة) رفع التوقع الصافي من ${splitRes.beforeOos.expectancyPct}% إلى ${splitRes.afterOos.expectancyPct}% ونسبة النجاح إلى ${splitRes.afterOos.winRatePct}%.`,
          evidenceEn: `Out-of-sample split (${splitRes.afterOos.sampleCount} trades) improved expectancy from ${splitRes.beforeOos.expectancyPct}% to ${splitRes.afterOos.expectancyPct}%.`,
          currentParamLabel: `minEntryScore = ${currentMinScore}`,
          proposedParamLabel: `minEntryScore = ${splitRes.bestCandidate}`,
          paramKey: 'minEntryScore',
          targetArea: 'paper_config',
          suggestedPaperPatch: {
            minEntryScore: splitRes.bestCandidate,
          },
          beforeOos: splitRes.beforeOos,
          afterOos: splitRes.afterOos,
          confidencePct: conf.pct,
          confidenceLabelAr: conf.labelAr,
          confidenceLabelEn: conf.labelEn,
          sampleSize: scoredSubset.length,
          thresholdsTestedCount: splitRes.thresholdsTestedCount,
          overfittingWarningAr: splitRes.overfittingWarningAr,
          overfittingWarningEn: splitRes.overfittingWarningEn,
          disclaimerAr: TRAINING_DISCLAIMER_AR,
          disclaimerEn: TRAINING_DISCLAIMER_EN,
          simulationConfig: {
            symbol: rep.symbol,
            timeframe: rep.timeframe,
            strategy: btStrategy,
            baselineMinScore: currentMinScore,
            proposedMinScore: splitRes.bestCandidate,
            baselineSlPct: currentSlPct,
            proposedSlPct: currentSlPct,
            baselineTpPct: currentTpPct,
            proposedTpPct: currentTpPct,
          },
        });
      }
    }

    // 2. BTC Regime Guard Filter (Train/Test Split)
    const btcBearishRecords = scope.subset.filter(
      (r) => r.entryContext.btcRegime === 'bearish'
    );
    if (btcBearishRecords.length >= 5) {
      const splitBtc = evaluateThresholdSplit({
        records: scope.subset,
        candidates: [true],
        predicate: (r) => r.entryContext.btcRegime !== 'bearish',
        minSampleSize,
      });
      if (
        splitBtc.bestCandidate &&
        splitBtc.beforeOos &&
        splitBtc.afterOos &&
        splitBtc.oosGainPct > 0.05
      ) {
        const conf = computeConfidenceScore({
          sampleSize: scope.subset.length,
          beforeOos: splitBtc.beforeOos,
          afterOos: splitBtc.afterOos,
          hasOverfittingWarning: false,
        });
        recommendations.push({
          id: `rec-${environment}-${scope.strategyKey}-btc-guard`,
          strategyKey: scope.strategyKey,
          strategyLabelAr: scope.labelAr,
          strategyLabelEn: scope.labelEn,
          environment,
          type: 'enable_btc_guard',
          priority: 'high',
          titleAr: `تفعيل فلتر منع الدخول أثناء هبوط البيتكوين (BTC Guard)`,
          titleEn: `Enforce BTC Regime Guard against bearish entries`,
          evidenceAr: `تم رصد ${btcBearishRecords.length} صفقة دخلت في بيئة BTC هابط. استبعادها رفع التوقع الخارجي من ${splitBtc.beforeOos.expectancyPct}% إلى ${splitBtc.afterOos.expectancyPct}%.`,
          evidenceEn: `${btcBearishRecords.length} entries occurred in bearish BTC regime; filtering improved OOS expectancy to ${splitBtc.afterOos.expectancyPct}%.`,
          currentParamLabel:
            currentPaperConfig.respectBtcGuard === false
              ? 'BTC Guard = معطّل'
              : 'BTC Guard = مفعّل (تحقق من الشدة)',
          proposedParamLabel: 'respectBtcGuard = true + btcGuardEnabled = true',
          paramKey: 'respectBtcGuard',
          targetArea: 'paper_config',
          suggestedPaperPatch: { respectBtcGuard: true },
          suggestedScannerPatch: { btcGuardEnabled: true },
          beforeOos: splitBtc.beforeOos,
          afterOos: splitBtc.afterOos,
          confidencePct: conf.pct,
          confidenceLabelAr: conf.labelAr,
          confidenceLabelEn: conf.labelEn,
          sampleSize: scope.subset.length,
          thresholdsTestedCount: 1,
          overfittingWarningAr: null,
          overfittingWarningEn: null,
          disclaimerAr: TRAINING_DISCLAIMER_AR,
          disclaimerEn: TRAINING_DISCLAIMER_EN,
        });
      }
    }

    // 3. Stop-Loss Calibration (tighten wide drawdown OR widen tight whipsaws)
    const lossDiag = diagnoseLosses(scope.subset);
    const tightStops = lossDiag.causes.find((c) => c.cause === 'tight_stop');
    const severeSlLosses = scope.subset.filter(
      (r) => r.netPnlPct <= -Math.max(1.8, currentSlPct * 1.2)
    );

    if (
      tightStops &&
      lossDiag.totalLosses >= 8 &&
      tightStops.sharePct >= 35 &&
      currentSlPct < 2.2
    ) {
      const proposedSl = Number(Math.min(2.5, currentSlPct + 0.5).toFixed(2));
      const splitWiden = evaluateThresholdSplit({
        records: scope.subset,
        candidates: [proposedSl],
        predicate: (r) =>
          !(
            r.exitReason === 'stop_loss' &&
            r.maxProfitPct >= 0.45 &&
            Math.abs(r.netPnlPct) < currentSlPct + 0.15
          ),
        minSampleSize,
      });
      if (splitWiden.beforeOos && splitWiden.afterOos) {
        const conf = computeConfidenceScore({
          sampleSize: scope.subset.length,
          beforeOos: splitWiden.beforeOos,
          afterOos: splitWiden.afterOos,
          hasOverfittingWarning: false,
        });
        recommendations.push({
          id: `rec-${environment}-${scope.strategyKey}-widen-sl`,
          strategyKey: scope.strategyKey,
          strategyLabelAr: scope.labelAr,
          strategyLabelEn: scope.labelEn,
          environment,
          type: 'adjust_stop_loss',
          priority: 'medium',
          titleAr: `توسيع وقف الخسارة إلى ${proposedSl}% لتقليل الضرب السريع (${scope.labelAr})`,
          titleEn: `Widen stop-loss to ${proposedSl}% to avoid premature whipsaws`,
          evidenceAr: `${tightStops.sharePct}% من الخسائر (${tightStops.count} صفقة) ضُربت بوقف ضيق رغم وصولها لربح أولي إيجابي.`,
          evidenceEn: `${tightStops.sharePct}% of losses (${tightStops.count} trades) suffered tight-stop whipsaws.`,
          currentParamLabel: `stopLossPct = ${currentSlPct}%`,
          proposedParamLabel: `stopLossPct = ${proposedSl}%`,
          paramKey: 'stopLossPct',
          targetArea: 'paper_config',
          suggestedPaperPatch: {
            stopLossEnabled: true,
            stopLossPct: proposedSl,
          },
          beforeOos: splitWiden.beforeOos,
          afterOos: splitWiden.afterOos,
          confidencePct: conf.pct,
          confidenceLabelAr: conf.labelAr,
          confidenceLabelEn: conf.labelEn,
          sampleSize: scope.subset.length,
          thresholdsTestedCount: 1,
          overfittingWarningAr: null,
          overfittingWarningEn: null,
          disclaimerAr: TRAINING_DISCLAIMER_AR,
          disclaimerEn: TRAINING_DISCLAIMER_EN,
          simulationConfig: {
            symbol: rep.symbol,
            timeframe: rep.timeframe,
            strategy: btStrategy,
            baselineMinScore: currentMinScore,
            proposedMinScore: currentMinScore,
            baselineSlPct: currentSlPct,
            proposedSlPct: proposedSl,
            baselineTpPct: currentTpPct,
            proposedTpPct: currentTpPct,
          },
        });
      }
    } else if (severeSlLosses.length >= 6 && currentSlPct > 1.2) {
      const candidateSls = [1.0, 1.2, 1.4, 1.6].filter((v) => v < currentSlPct);
      const splitTight = evaluateThresholdSplit({
        records: scope.subset,
        candidates: candidateSls,
        predicate: (r, slCap) => r.netPnlPct >= -slCap,
        minSampleSize,
      });
      if (
        splitTight.bestCandidate !== null &&
        splitTight.beforeOos &&
        splitTight.afterOos &&
        splitTight.oosGainPct > 0.05
      ) {
        const conf = computeConfidenceScore({
          sampleSize: scope.subset.length,
          beforeOos: splitTight.beforeOos,
          afterOos: splitTight.afterOos,
          hasOverfittingWarning: Boolean(splitTight.overfittingWarningAr),
        });
        recommendations.push({
          id: `rec-${environment}-${scope.strategyKey}-tighten-sl`,
          strategyKey: scope.strategyKey,
          strategyLabelAr: scope.labelAr,
          strategyLabelEn: scope.labelEn,
          environment,
          type: 'adjust_stop_loss',
          priority: 'medium',
          titleAr: `تضييق وقف الخسارة الأقصى إلى ${splitTight.bestCandidate}% (${scope.labelAr})`,
          titleEn: `Tighten stop-loss to ${splitTight.bestCandidate}% (${scope.labelEn})`,
          evidenceAr: `الحد من الخسائر الكبيرة (${severeSlLosses.length} صفقة بتراجع حاد) حسّن التوقع الخارجي من ${splitTight.beforeOos.expectancyPct}% إلى ${splitTight.afterOos.expectancyPct}%.`,
          evidenceEn: `Capping tail losses improved OOS expectancy from ${splitTight.beforeOos.expectancyPct}% to ${splitTight.afterOos.expectancyPct}%.`,
          currentParamLabel: `stopLossPct = ${currentSlPct}%`,
          proposedParamLabel: `stopLossPct = ${splitTight.bestCandidate}%`,
          paramKey: 'stopLossPct',
          targetArea: 'paper_config',
          suggestedPaperPatch: {
            stopLossEnabled: true,
            stopLossPct: splitTight.bestCandidate,
          },
          beforeOos: splitTight.beforeOos,
          afterOos: splitTight.afterOos,
          confidencePct: conf.pct,
          confidenceLabelAr: conf.labelAr,
          confidenceLabelEn: conf.labelEn,
          sampleSize: scope.subset.length,
          thresholdsTestedCount: splitTight.thresholdsTestedCount,
          overfittingWarningAr: splitTight.overfittingWarningAr,
          overfittingWarningEn: splitTight.overfittingWarningEn,
          disclaimerAr: TRAINING_DISCLAIMER_AR,
          disclaimerEn: TRAINING_DISCLAIMER_EN,
          simulationConfig: {
            symbol: rep.symbol,
            timeframe: rep.timeframe,
            strategy: btStrategy,
            baselineMinScore: currentMinScore,
            proposedMinScore: currentMinScore,
            baselineSlPct: currentSlPct,
            proposedSlPct: splitTight.bestCandidate,
            baselineTpPct: currentTpPct,
            proposedTpPct: currentTpPct,
          },
        });
      }
    }

    // 4. Weak UTC Hours Exclusion (derived strictly on Train, verified on OOS Test)
    const sortedChron = [...scope.subset].sort((a, b) => a.entryTime - b.entryTime);
    const splitAt = Math.floor(sortedChron.length * 0.65);
    const trainSlice = sortedChron.slice(0, splitAt);
    const hourBuckets = new Map<number, TrainingRecord[]>();
    for (const r of trainSlice) {
      hourBuckets.set(r.entryContext.hourUtc, [
        ...(hourBuckets.get(r.entryContext.hourUtc) || []),
        r,
      ]);
    }
    const weakHours = Array.from(hourBuckets.entries())
      .filter(([, list]) => {
        if (list.length < 3) return false;
        const avg = list.reduce((s, r) => s + r.netPnlPct, 0) / list.length;
        const wr = (list.filter((r) => r.netPnlPct > 0).length / list.length) * 100;
        return avg < -0.3 && wr < 40;
      })
      .map(([h]) => h)
      .slice(0, 4);

    if (weakHours.length > 0) {
      const hourSet = new Set(weakHours);
      const splitHours = evaluateThresholdSplit({
        records: scope.subset,
        candidates: [weakHours],
        predicate: (r) => !hourSet.has(r.entryContext.hourUtc),
        minSampleSize,
      });
      if (
        splitHours.bestCandidate &&
        splitHours.beforeOos &&
        splitHours.afterOos &&
        splitHours.oosGainPct > 0.05
      ) {
        const conf = computeConfidenceScore({
          sampleSize: scope.subset.length,
          beforeOos: splitHours.beforeOos,
          afterOos: splitHours.afterOos,
          hasOverfittingWarning: true,
        });
        const hrsText = weakHours
          .map((h) => `${String(h).padStart(2, '0')}:00`)
          .join(', ');
        recommendations.push({
          id: `rec-${environment}-${scope.strategyKey}-hours-${weakHours.join('_')}`,
          strategyKey: scope.strategyKey,
          strategyLabelAr: scope.labelAr,
          strategyLabelEn: scope.labelEn,
          environment,
          type: 'exclude_weak_hours',
          priority: 'medium',
          titleAr: `تجنب ساعات التداول الضعيفة (${hrsText} UTC)`,
          titleEn: `Avoid weak UTC trading hours (${hrsText})`,
          evidenceAr: `في بيانات الاختبار الخارجية، أدى استبعاد الساعات (${hrsText} UTC) إلى رفع التوقع من ${splitHours.beforeOos.expectancyPct}% إلى ${splitHours.afterOos.expectancyPct}%.`,
          evidenceEn: `Excluding weak UTC hours (${hrsText}) raised OOS expectancy from ${splitHours.beforeOos.expectancyPct}% to ${splitHours.afterOos.expectancyPct}%.`,
          currentParamLabel: 'كل الساعات مفعّلة (00–23 UTC)',
          proposedParamLabel: `استبعاد ${hrsText} UTC`,
          paramKey: 'excludeHoursUtc',
          targetArea: 'scanner_settings',
          beforeOos: splitHours.beforeOos,
          afterOos: splitHours.afterOos,
          confidencePct: conf.pct,
          confidenceLabelAr: conf.labelAr,
          confidenceLabelEn: conf.labelEn,
          sampleSize: scope.subset.length,
          thresholdsTestedCount: hourBuckets.size,
          overfittingWarningAr:
            'ملاحظة إحصائية: تصفية الساعات قد تتأثر بتقلبات عابرة — راقب أسبوعاً إضافياً قبل الاستبعاد الدائم.',
          overfittingWarningEn:
            'Hour-of-day filters carry seasonal risk; verify over an extra forward week.',
          disclaimerAr: TRAINING_DISCLAIMER_AR,
          disclaimerEn: TRAINING_DISCLAIMER_EN,
        });
      }
    }

    // 5. Weak Symbols Exclusion (derived strictly on Train, verified on OOS Test)
    const symTrainMap = new Map<string, TrainingRecord[]>();
    for (const r of trainSlice) {
      symTrainMap.set(r.symbol, [...(symTrainMap.get(r.symbol) || []), r]);
    }
    const weakSymbols = Array.from(symTrainMap.entries())
      .filter(([, list]) => {
        if (list.length < 3) return false;
        const avg = list.reduce((s, r) => s + r.netPnlPct, 0) / list.length;
        const wr = (list.filter((r) => r.netPnlPct > 0).length / list.length) * 100;
        return avg < -0.4 && wr < 40;
      })
      .map(([sym]) => sym)
      .slice(0, 5);

    if (weakSymbols.length > 0) {
      const weakSet = new Set(weakSymbols);
      const splitSym = evaluateThresholdSplit({
        records: scope.subset,
        candidates: [weakSymbols],
        predicate: (r) => !weakSet.has(r.symbol),
        minSampleSize,
      });
      if (
        splitSym.bestCandidate &&
        splitSym.beforeOos &&
        splitSym.afterOos &&
        splitSym.oosGainPct > 0.05
      ) {
        const conf = computeConfidenceScore({
          sampleSize: scope.subset.length,
          beforeOos: splitSym.beforeOos,
          afterOos: splitSym.afterOos,
          hasOverfittingWarning: symTrainMap.size >= 8,
        });
        const existingExcluded = currentScannerSettings.excludedAssets || [];
        const baseSymbolsToExclude = weakSymbols.map((s) =>
          s.replace(/USDT$/, '')
        );
        const mergedExcluded = Array.from(
          new Set([...existingExcluded, ...baseSymbolsToExclude])
        );
        recommendations.push({
          id: `rec-${environment}-${scope.strategyKey}-symbols-${weakSymbols.join('_')}`,
          strategyKey: scope.strategyKey,
          strategyLabelAr: scope.labelAr,
          strategyLabelEn: scope.labelEn,
          environment,
          type: 'exclude_weak_symbols',
          priority: 'medium',
          titleAr: `استبعاد العملات ضعيفة الأداء (${weakSymbols.join(', ')})`,
          titleEn: `Exclude underperforming symbols (${weakSymbols.join(', ')})`,
          evidenceAr: `العملات (${weakSymbols.join(', ')}) حققت توقعاً سلبياً في عيّنة التدريب، واستبعادها رفع التوقع الخارجي من ${splitSym.beforeOos.expectancyPct}% إلى ${splitSym.afterOos.expectancyPct}%.`,
          evidenceEn: `Excluding ${weakSymbols.join(', ')} raised OOS expectancy from ${splitSym.beforeOos.expectancyPct}% to ${splitSym.afterOos.expectancyPct}%.`,
          currentParamLabel: `${existingExcluded.length} أصول مستبعدة`,
          proposedParamLabel: `إضافة ${baseSymbolsToExclude.join(', ')} للاستبعاد`,
          paramKey: 'excludedAssets',
          targetArea: 'scanner_settings',
          suggestedScannerPatch: {
            excludedAssets: mergedExcluded,
          },
          beforeOos: splitSym.beforeOos,
          afterOos: splitSym.afterOos,
          confidencePct: conf.pct,
          confidenceLabelAr: conf.labelAr,
          confidenceLabelEn: conf.labelEn,
          sampleSize: scope.subset.length,
          thresholdsTestedCount: symTrainMap.size,
          overfittingWarningAr:
            symTrainMap.size >= 8
              ? `تم فحص ${symTrainMap.size} عملات؛ تجنب الإفراط في استبعاد العملات بناءً على خسائر قصيرة الأمد.`
              : null,
          overfittingWarningEn:
            symTrainMap.size >= 8
              ? `Evaluated across ${symTrainMap.size} symbols; avoid overfitting symbol blacklists.`
              : null,
          disclaimerAr: TRAINING_DISCLAIMER_AR,
          disclaimerEn: TRAINING_DISCLAIMER_EN,
        });
      }
    }
  }

  return recommendations.sort((a, b) => b.confidencePct - a.confidencePct);
}

/**
 * Generates actionable recommendations strictly isolated by environment.
 * Never mixes testnet/paper with live_real, and never emits parameter tuning for < 30 trades.
 */
export function generateTrainingRecommendations(params: {
  allRecords: TrainingRecord[];
  environment?: TrainingEnvironment | 'all_isolated';
  currentPaperConfig: PaperPortfolioConfig;
  currentScannerSettings: ScannerSettings;
  minSampleSize?: number;
}): TrainingRecommendation[] {
  const minSample = params.minSampleSize ?? MIN_TRAINING_SAMPLE_SIZE;
  const env = params.environment ?? 'all_isolated';

  if (env !== 'all_isolated') {
    const scoped = filterRecordsByEnvironment(params.allRecords, env);
    return generateForSingleEnvironment({
      records: scoped,
      environment: env,
      currentPaperConfig: params.currentPaperConfig,
      currentScannerSettings: params.currentScannerSettings,
      minSampleSize: minSample,
    });
  }

  const envs: TrainingEnvironment[] = [
    'live_real',
    'paper',
    'live_testnet',
    'signal_tracking',
  ];
  const combined: TrainingRecommendation[] = [];
  for (const singleEnv of envs) {
    const subset = params.allRecords.filter((r) => r.environment === singleEnv);
    if (subset.length === 0) continue;
    combined.push(
      ...generateForSingleEnvironment({
        records: subset,
        environment: singleEnv,
        currentPaperConfig: params.currentPaperConfig,
        currentScannerSettings: params.currentScannerSettings,
        minSampleSize: minSample,
      })
    );
  }
  return combined.sort((a, b) => b.confidencePct - a.confidencePct);
}

/**
 * Pure Read-Only Backtest Simulation comparison for a recommendation.
 * Uses backtest.ts directly without modifying any live setting or position.
 */
export function simulateRecommendationComparison(params: {
  candles: Candle[];
  recommendationId: string;
  symbol: string;
  timeframe: Timeframe;
  strategy: BacktestStrategyId;
  baselineMinScore: number;
  proposedMinScore: number;
  baselineSlPct?: number;
  proposedSlPct?: number;
  baselineTpPct?: number;
  proposedTpPct?: number;
  holdingBars?: number;
  feePct?: number;
  slippagePct?: number;
  explosionConfig?: ExplosionConfig;
}): TrainingSimulationResult {
  const baseCfg: BacktestConfig = {
    symbol: params.symbol,
    strategy: params.strategy,
    timeframe: params.timeframe,
    lookbackBars: params.candles.length,
    holdingBars: params.holdingBars ?? 10,
    feePct: params.feePct ?? 0.1,
    slippagePct: params.slippagePct ?? 0.05,
    minScore: params.baselineMinScore,
    stopLossPct: params.baselineSlPct,
    takeProfitPct: params.baselineTpPct,
  };
  const proposedCfg: BacktestConfig = {
    ...baseCfg,
    minScore: params.proposedMinScore,
    stopLossPct: params.proposedSlPct ?? params.baselineSlPct,
    takeProfitPct: params.proposedTpPct ?? params.baselineTpPct,
  };

  const baseline = runBacktest(params.candles, baseCfg, params.explosionConfig);
  const proposed = runBacktest(
    params.candles,
    proposedCfg,
    params.explosionConfig
  );

  const round2 = (n: number) => Number(n.toFixed(2));
  const round3 = (n: number) => Number(n.toFixed(3));

  return {
    recommendationId: params.recommendationId,
    symbol: params.symbol,
    timeframe: params.timeframe,
    strategy: params.strategy,
    lookbackBars: params.candles.length,
    baseline,
    proposed,
    delta: {
      winRatePct: round2(
        proposed.winRateAfterFeesPct - baseline.winRateAfterFeesPct
      ),
      netProfitPct: round2((proposed.netProfitPct ?? 0) - (baseline.netProfitPct ?? 0)),
      expectancyPct: round3((proposed.expectancyPct ?? 0) - (baseline.expectancyPct ?? 0)),
      profitFactor: round2((proposed.profitFactor ?? 0) - (baseline.profitFactor ?? 0)),
      maxDrawdownPct: round2(proposed.maxDrawdownPct - baseline.maxDrawdownPct),
      oosWinRatePct: round2(
        (proposed.outOfSample?.winRatePct ?? 0) - (baseline.outOfSample?.winRatePct ?? 0)
      ),
      oosExpectancyPct: round3(
        (proposed.outOfSample?.expectancyPct ?? 0) - (baseline.outOfSample?.expectancyPct ?? 0)
      ),
    },
    disclaimerAr: TRAINING_DISCLAIMER_AR,
    disclaimerEn: TRAINING_DISCLAIMER_EN,
  };
}

/**
 * Evaluates post-apply outcome impact for every manually applied recommendation.
 */
export function evaluateAppliedRecommendationsImpact(params: {
  logs: AppliedRecommendationLog[];
  records: TrainingRecord[];
}): AppliedRecommendationImpact[] {
  return params.logs.map((log) => {
    const postRecords = params.records.filter(
      (r) =>
        r.exitTime > log.appliedAt &&
        (log.strategyKey === 'all' || r.strategyKey === log.strategyKey)
    );
    const bucket = computeMetricsBucket({
      key: log.id,
      labelAr: log.titleAr,
      labelEn: log.titleAr,
      records: postRecords,
      minSampleSize: 10,
    });
    const expDelta =
      bucket.expectancyPct !== null &&
      log.baselineSnapshot.expectancyPct !== null
        ? Number(
            (bucket.expectancyPct - log.baselineSnapshot.expectancyPct).toFixed(3)
          )
        : null;
    const wrDelta =
      bucket.winRatePct !== null && log.baselineSnapshot.winRatePct !== null
        ? Number((bucket.winRatePct - log.baselineSnapshot.winRatePct).toFixed(2))
        : null;

    let statusLabelAr = `قيد المراقبة (${postRecords.length} صفقة لاحقة)`;
    if (postRecords.length >= 10 && expDelta !== null) {
      statusLabelAr =
        expDelta > 0
          ? `أثر إيجابي (+${expDelta}% توقع)`
          : expDelta < 0
            ? `أثر سلبي (${expDelta}% توقع)`
            : 'أثر محايد';
    }

    return {
      log,
      postCount: postRecords.length,
      postWinRatePct: bucket.winRatePct,
      postExpectancyPct: bucket.expectancyPct,
      postProfitFactor: bucket.profitFactor,
      expectancyDeltaPct: expDelta,
      winRateDeltaPct: wrDelta,
      sufficientPostSample: postRecords.length >= 10,
      statusLabelAr,
    };
  });
}
