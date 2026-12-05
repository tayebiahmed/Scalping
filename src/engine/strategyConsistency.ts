import type {
  CenterLifecycleStage,
  CandidateTier,
  ConsistencyCheckItem,
  EngineSignalVote,
  IndependentLevelsAudit,
  InternalAlertItem,
  PrePumpHorizonSummary,
  SpotEligibilityStatus,
  ValidatedCandidateDto,
} from './strategyIntelligenceTypes.ts';
import type { PlatformMarket } from './platformTypes.ts';
import type { Timeframe, UnifiedScanResult } from './types.ts';

const LEVERAGED_TOKEN_SUFFIXES = ['UPUSDT', 'DOWNUSDT', 'BULLUSDT', 'BEARUSDT'] as const;

const TIMEFRAME_MS: Record<string, number> = {
  '1m': 60_000,
  '3m': 180_000,
  '5m': 300_000,
  '15m': 900_000,
  '30m': 1_800_000,
  '1h': 3_600_000,
  '2h': 7_200_000,
  '4h': 14_400_000,
  '6h': 21_600_000,
  '12h': 43_200_000,
  '1d': 86_400_000,
};

function finiteOrNull(v: unknown): number | null {
  return typeof v === 'number' && Number.isFinite(v) ? v : null;
}

export function isLeveragedTokenSymbol(symbol: string): boolean {
  const upper = symbol.trim().toUpperCase();
  return LEVERAGED_TOKEN_SUFFIXES.some((suffix) => upper.endsWith(suffix));
}

export function evaluateSpotEligibility(
  symbol: string,
  quoteVolume24hUsd: number | null,
  marketRecord?: Pick<PlatformMarket, 'binanceStatus' | 'isEnabled' | 'baseAsset'> | null
): {
  status: SpotEligibilityStatus;
  reasonAr: string;
  reasonEn: string;
} {
  if (isLeveragedTokenSymbol(symbol)) {
    return {
      status: 'leveraged_token_excluded',
      reasonAr: 'رمز ذو رافعة (UP/DOWN/BULL/BEAR) مستبعد من معايير الفوري القياسية',
      reasonEn: 'Leveraged token (UP/DOWN/BULL/BEAR) excluded from standard Spot eligibility',
    };
  }
  if (marketRecord && (marketRecord.binanceStatus !== 'TRADING' || !marketRecord.isEnabled)) {
    return {
      status: 'halted_or_restricted',
      reasonAr: 'السوق موقوف أو معطل في إعدادات أزواج المنصة',
      reasonEn: 'Market is halted or disabled in platform market settings',
    };
  }
  if (quoteVolume24hUsd !== null && quoteVolume24hUsd < 250_000) {
    return {
      status: 'low_liquidity',
      reasonAr: 'سيولة 24 ساعة أقل من الحد الأدنى الموصى به ($250K)',
      reasonEn: '24h quote volume is below recommended $250K Spot liquidity floor',
    };
  }
  return {
    status: 'eligible',
    reasonAr: 'مؤهل للتداول الفوري (Spot USDT)',
    reasonEn: 'Eligible Binance Spot USDT pair',
  };
}

export function auditReferenceLevels(params: {
  currentPrice: number | null;
  entryPrice: number | null;
  stopLoss: number | null;
  tp1: number | null;
  tp2: number | null;
  tp3: number | null;
  sourceRr: number | null;
  resistanceLevel: number | null;
}): IndependentLevelsAudit {
  const {
    currentPrice,
    entryPrice,
    stopLoss,
    tp1,
    tp2,
    tp3,
    sourceRr,
    resistanceLevel,
  } = params;

  const hasEntry = entryPrice !== null && entryPrice > 0;
  const hasStopLoss = stopLoss !== null && stopLoss > 0;
  const hasTargets = tp1 !== null && tp1 > 0;

  let entryRelationToPrice: IndependentLevelsAudit['entryRelationToPrice'] = 'unavailable';
  let distanceToPlannedEntryPct: number | null = null;
  if (hasEntry && currentPrice !== null && currentPrice > 0) {
    const diffPct = ((entryPrice - currentPrice) / currentPrice) * 100;
    distanceToPlannedEntryPct = Number(diffPct.toFixed(2));
    if (diffPct > 0.5) {
      entryRelationToPrice = 'conditional_breakout_above';
    } else if (diffPct < -0.5) {
      entryRelationToPrice = 'pullback_limit_below';
    } else {
      entryRelationToPrice = 'at_market';
    }
  }

  let distanceToResistancePct: number | null = null;
  if (resistanceLevel !== null && resistanceLevel > 0 && currentPrice !== null && currentPrice > 0) {
    distanceToResistancePct = Number(
      (((resistanceLevel - currentPrice) / currentPrice) * 100).toFixed(2)
    );
  }

  const slOrderValid = Boolean(hasEntry && hasStopLoss && stopLoss < entryPrice);

  let tpOrderValid = Boolean(hasEntry && hasTargets && tp1 > entryPrice);
  if (tpOrderValid && tp2 !== null && tp2 > 0 && tp2 <= tp1!) {
    tpOrderValid = false;
  }
  if (tpOrderValid && tp3 !== null && tp3 > 0) {
    const prevTp = tp2 !== null && tp2 > 0 ? tp2 : tp1!;
    if (tp3 <= prevTp) {
      tpOrderValid = false;
    }
  }

  let computedRiskPct: number | null = null;
  let computedRewardTp1Pct: number | null = null;
  let computedRrTp1: number | null = null;
  let computedRrTp2: number | null = null;

  if (hasEntry && hasStopLoss && slOrderValid) {
    const risk = entryPrice - stopLoss;
    computedRiskPct = Number(((risk / entryPrice) * 100).toFixed(2));
    if (hasTargets && tp1 > entryPrice) {
      const reward1 = tp1 - entryPrice;
      computedRewardTp1Pct = Number(((reward1 / entryPrice) * 100).toFixed(2));
      computedRrTp1 = Number((reward1 / risk).toFixed(2));
    }
    if (tp2 !== null && tp2 > entryPrice) {
      computedRrTp2 = Number(((tp2 - entryPrice) / risk).toFixed(2));
    }
  }

  return {
    hasEntry,
    hasStopLoss,
    hasTargets,
    entryRelationToPrice,
    distanceToPlannedEntryPct,
    distanceToResistancePct,
    computedRiskPct,
    computedRewardTp1Pct,
    computedRrTp1,
    computedRrTp2,
    sourceRr,
    slOrderValid,
    tpOrderValid,
    levelsAuditPassed: hasEntry && hasStopLoss && hasTargets && slOrderValid && tpOrderValid,
  };
}

function resolvePrimaryEngine(result: UnifiedScanResult): {
  engineId: string;
  nameAr: string;
  nameEn: string;
  timeframe: string;
} {
  const pe = result.preExplosion;
  if (pe && pe.preExplosionScore >= 60) {
    if (pe.lifecycle.stage === 'Accumulation' || pe.lifecycle.stage === 'Compression') {
      return {
        engineId: 'preExplosion',
        nameAr: 'رادار الانفجار المبكر (Pre-Explosion)',
        nameEn: 'Explosion Radar AI (Pre-Explosion)',
        timeframe: pe.mtfMatrix?.primaryTf || result.earlyDetection.timeframe,
      };
    }
  }
  if (result.pumpCandidate && result.pumpCandidate.score >= 65 && !result.pumpCandidate.alreadyExtended) {
    return {
      engineId: 'pumpCandidate',
      nameAr: 'ماسح ما قبل البامب (PRE-PUMP)',
      nameEn: 'PRE-PUMP Scanner',
      timeframe: result.pumpCandidate.timeframe,
    };
  }
  if (result.scalpingExplosion && result.scalpingExplosion.score >= 70) {
    return {
      engineId: 'scalpingExplosion',
      nameAr: 'اسكالبينج لحظي (Instant Scalping)',
      nameEn: 'Instant Scalping Engine',
      timeframe: result.scalpingExplosion.timeframe,
    };
  }
  if (result.breakout?.phase === 'breakout_confirmed' || result.earlyDetection.confirmationStatus === 'confirmed') {
    return {
      engineId: 'breakout',
      nameAr: 'تأكيد الاختراق والزخم',
      nameEn: 'Breakout Confirmation',
      timeframe: result.breakout?.timeframe || result.earlyDetection.timeframe,
    };
  }
  if (result.earlyDetection.score >= result.momentum.score) {
    return {
      engineId: 'earlyDetection',
      nameAr: 'الكشف المبكر المتقدم',
      nameEn: 'Advanced Early Detection',
      timeframe: result.earlyDetection.timeframe,
    };
  }
  return {
    engineId: 'momentum',
    nameAr: 'محرك الزخم (Momentum)',
    nameEn: 'Momentum Engine',
    timeframe: result.momentum.timeframe,
  };
}

function deriveEngineVotes(result: UnifiedScanResult): EngineSignalVote[] {
  const votes: EngineSignalVote[] = [];

  const pushVote = (
    engineId: string,
    labelAr: string,
    labelEn: string,
    timeframe: string | null,
    score: number | null,
    classification: string | null,
    isBearishOrCaution = false
  ) => {
    if (score === null) {
      votes.push({
        engineId,
        labelAr,
        labelEn,
        timeframe,
        score: null,
        classification: null,
        stance: 'unavailable',
        available: false,
      });
      return;
    }
    let stance: EngineSignalVote['stance'] = 'neutral';
    if (isBearishOrCaution) {
      stance = 'caution_or_bearish';
    } else if (score >= 65) {
      stance = 'bullish';
    } else if (score < 45) {
      stance = 'caution_or_bearish';
    }
    votes.push({
      engineId,
      labelAr,
      labelEn,
      timeframe,
      score,
      classification,
      stance,
      available: true,
    });
  };

  pushVote(
    'earlyDetection',
    'الكشف المبكر',
    'Early Detection',
    result.earlyDetection?.timeframe || null,
    finiteOrNull(result.earlyDetection?.score),
    result.earlyDetection?.classification || null,
    result.earlyDetection?.classification === 'Failed Breakout' ||
      result.earlyDetection?.classification === 'High Volatility Risk'
  );

  pushVote(
    'preExplosion',
    'رادار ما قبل الانفجار',
    'Explosion Radar AI',
    result.preExplosion?.mtfMatrix?.primaryTf || null,
    finiteOrNull(result.preExplosion?.preExplosionScore),
    result.preExplosion?.lifecycle?.stage || null,
    result.preExplosion?.lifecycle?.stage === 'Failed Breakout' ||
      result.preExplosion?.lifecycle?.stage === 'Exhaustion'
  );

  pushVote(
    'pumpCandidate',
    'ماسح ما قبل البامب',
    'PRE-PUMP Scanner',
    result.pumpCandidate?.timeframe || null,
    finiteOrNull(result.pumpCandidate?.score),
    result.pumpCandidate?.stage || null,
    Boolean(result.pumpCandidate?.alreadyExtended || result.pumpCandidate?.stage === 'already_pumped')
  );

  pushVote(
    'preBreakout',
    'ما قبل الاختراق',
    'Pre-Breakout',
    result.preBreakout?.timeframe || null,
    finiteOrNull(result.preBreakout?.score),
    result.preBreakout?.phase || null,
    result.preBreakout?.phase === 'failed_breakout'
  );

  pushVote(
    'momentum',
    'الزخم',
    'Momentum',
    result.momentum?.timeframe || null,
    finiteOrNull(result.momentum?.score),
    result.momentum?.phase || null
  );

  pushVote(
    'breakout',
    'الاختراق',
    'Breakout Confirmation',
    result.breakout?.timeframe || null,
    finiteOrNull(result.breakout?.score),
    result.breakout?.phase || null,
    result.breakout?.phase === 'false_breakout_risk'
  );

  pushVote(
    'scalpingExplosion',
    'اسكالبينج لحظي',
    'Instant Scalping',
    result.scalpingExplosion?.timeframe || null,
    finiteOrNull(result.scalpingExplosion?.score),
    result.scalpingExplosion?.phase || null,
    result.scalpingExplosion?.phase === 'overextended_exhaustion'
  );

  pushVote(
    'scalping',
    'محرك الاسكالبينج',
    'Scalping Engine',
    result.scalping?.timeframe || null,
    finiteOrNull(result.scalping?.score),
    result.scalping?.phase || null
  );

  pushVote(
    'explosion',
    'ارتداد الدعم المؤسسي',
    'Institutional Support Rebound',
    result.explosion?.timeframe || null,
    finiteOrNull(result.explosion?.score),
    result.explosion?.phase || null
  );

  return votes;
}

export function validateScanCandidate(
  result: UnifiedScanResult,
  options?: {
    nowMs?: number;
    marketRecord?: Pick<PlatformMarket, 'binanceStatus' | 'isEnabled' | 'baseAsset'> | null;
  }
): ValidatedCandidateDto {
  const nowMs = options?.nowMs ?? Date.now();
  const checks: ConsistencyCheckItem[] = [];

  const currentPrice = finiteOrNull(result.price);
  const quoteVolume = finiteOrNull(result.quoteVolume);
  const updatedAt = finiteOrNull(result.updatedAt);
  const candleCloseTime = finiteOrNull(result.primaryIndicators?.lastCloseTime);

  const primary = resolvePrimaryEngine(result);
  const tfMs = TIMEFRAME_MS[String(primary.timeframe).toLowerCase()] ?? 3_600_000;

  // Freshness & expiration (strictly computed from actual timestamps, never fabricated)
  const ageMs = updatedAt !== null ? Math.max(0, nowMs - updatedAt) : null;
  const ageMinutes = ageMs !== null ? Math.round(ageMs / 60_000) : null;
  let freshnessStatus: ValidatedCandidateDto['freshnessStatus'] = 'unknown';
  if (ageMinutes !== null) {
    if (ageMinutes <= 20) freshnessStatus = 'fresh';
    else if (ageMinutes <= 60) freshnessStatus = 'aging';
    else freshnessStatus = 'stale';
  }

  if (freshnessStatus === 'stale') {
    checks.push({
      code: 'STALE_SIGNAL',
      severity: 'warning',
      titleAr: 'بيانات قديمة (Stale Data)',
      titleEn: 'Stale Signal Data',
      detailAr: `آخر تحديث منذ ${ageMinutes} دقيقة — قد تكون الأسعار أو السيولة قد تغيرت عن لحظة الفحص.`,
      detailEn: `Last updated ${ageMinutes}m ago — market price or order book may have moved.`,
      sourceValue: updatedAt,
      computedValue: `${ageMinutes}m`,
    });
  }

  const expirationWindowMs = Math.max(2 * 3_600_000, tfMs * 8);
  const expirationTimestamp = updatedAt !== null ? updatedAt + expirationWindowMs : null;
  const isExpired =
    updatedAt !== null &&
    nowMs - updatedAt > expirationWindowMs &&
    result.earlyDetection?.confirmationStatus !== 'confirmed';

  if (isExpired) {
    checks.push({
      code: 'EXPIRED_SIGNAL',
      severity: 'warning',
      titleAr: 'إشارة منتهية الصلاحية الزمنية',
      titleEn: 'Expired Signal Window',
      detailAr: `تجاوزت الإشارة نافذة ${Math.round(expirationWindowMs / 3_600_000)} ساعة على إطار ${primary.timeframe} دون تأكيد حديث.`,
      detailEn: `Signal exceeded ${Math.round(expirationWindowMs / 3_600_000)}h window on ${primary.timeframe} without fresh confirmation.`,
    });
  }

  // Spot eligibility
  const spotElig = evaluateSpotEligibility(result.symbol, quoteVolume, options?.marketRecord);
  if (spotElig.status !== 'eligible') {
    checks.push({
      code: 'NON_SPOT_ELIGIBLE',
      severity: spotElig.status === 'low_liquidity' ? 'warning' : 'critical',
      titleAr: 'تحذير أهلية التداول الفوري (Spot)',
      titleEn: 'Spot Market Eligibility Warning',
      detailAr: spotElig.reasonAr,
      detailEn: spotElig.reasonEn,
      sourceValue: result.symbol,
    });
  }

  // Reference levels (never overwrite!)
  const refs = result.referenceLevels;
  const entryPrice = finiteOrNull(refs?.entryPrice ?? result.entryPrice);
  const stopLoss = finiteOrNull(refs?.stopLoss);
  const invalidationLevel = finiteOrNull(refs?.invalidationLevel ?? refs?.stopLoss);
  const tp1 = finiteOrNull(refs?.tp1);
  const tp2 = finiteOrNull(refs?.tp2);
  const tp3 = finiteOrNull(refs?.tp3);
  const sourceRr = finiteOrNull(refs?.riskRewardRatio);
  const resistanceLevel = finiteOrNull(
    result.earlyDetection?.resistanceLevel ??
      result.preExplosion?.lifecycle?.nearestResistance ??
      result.primaryIndicators?.resistance
  );
  const supportLevel = finiteOrNull(result.primaryIndicators?.support);

  const levelsAudit = auditReferenceLevels({
    currentPrice,
    entryPrice,
    stopLoss,
    tp1,
    tp2,
    tp3,
    sourceRr,
    resistanceLevel,
  });

  if (!levelsAudit.hasEntry || !levelsAudit.hasStopLoss || !levelsAudit.hasTargets) {
    checks.push({
      code: 'MISSING_REFERENCE_LEVELS',
      severity: 'critical',
      titleAr: 'مستويات دخول أو أهداف مفقودة',
      titleEn: 'Missing Entry / Stop / Target Levels',
      detailAr: 'بعض المستويات المرجعية الأساسية غير متوفرة في مخرجات المحرك.',
      detailEn: 'One or more reference entry/invalidation/target levels are missing from engine output.',
    });
  } else {
    if (!levelsAudit.slOrderValid) {
      checks.push({
        code: 'INVALID_SL_ORDER',
        severity: 'critical',
        titleAr: 'تعارض في مستوى الإلغاء / وقف الخسارة',
        titleEn: 'Invalid Stop Loss / Invalidation Ordering',
        detailAr: `سعر وقف الخسارة (${stopLoss}) يجب أن يكون أقل من سعر الدخول المخطط (${entryPrice}) في الصفقات الصاعدة.`,
        detailEn: `Stop loss (${stopLoss}) must be strictly below planned entry (${entryPrice}) for long setups.`,
        sourceValue: stopLoss,
        computedValue: entryPrice,
      });
    }
    if (!levelsAudit.tpOrderValid) {
      checks.push({
        code: 'INVALID_TP_ORDER',
        severity: 'critical',
        titleAr: 'ترتيب أهداف الربح غير متسق',
        titleEn: 'Inconsistent Target Ordering (TP1/TP2/TP3)',
        detailAr: 'يجب أن تكون الأهداف أعلى من سعر الدخول ومتدرجة تصاعدياً (Entry < TP1 < TP2 < TP3).',
        detailEn: 'Take-profit targets must sit above planned entry in ascending order (Entry < TP1 < TP2 < TP3).',
        sourceValue: `${tp1}/${tp2}/${tp3}`,
      });
    }
    if (
      levelsAudit.slOrderValid &&
      levelsAudit.tpOrderValid &&
      levelsAudit.entryRelationToPrice === 'conditional_breakout_above'
    ) {
      checks.push({
        code: 'PENDING_ENTRY_ABOVE_PRICE',
        severity: 'info',
        titleAr: 'دخول مشروط باختراق أعلى السعر الحالي',
        titleEn: 'Conditional Breakout Entry Above Spot Price',
        detailAr: `الدخول المخطط (${entryPrice}) أعلى من السعر الحالي (${currentPrice}) بنسبة ${levelsAudit.distanceToPlannedEntryPct}% — هذا انتظار اختراق مقصود وليس خطأً.`,
        detailEn: `Planned entry (${entryPrice}) is ${levelsAudit.distanceToPlannedEntryPct}% above live price (${currentPrice}) — conditional breakout trigger.`,
        sourceValue: entryPrice,
        computedValue: currentPrice,
      });
    } else if (
      levelsAudit.slOrderValid &&
      levelsAudit.tpOrderValid &&
      levelsAudit.entryRelationToPrice === 'pullback_limit_below'
    ) {
      checks.push({
        code: 'PENDING_ENTRY_BELOW_PRICE',
        severity: 'info',
        titleAr: 'دخول مشروط بإعادة اختبار أدنى السعر الحالي',
        titleEn: 'Conditional Pullback Entry Below Spot Price',
        detailAr: `الدخول المخطط (${entryPrice}) أدنى من السعر الحالي (${currentPrice}) بنسبة ${Math.abs(levelsAudit.distanceToPlannedEntryPct ?? 0)}% — انتظار تراجع لمستوى دعم أفضل.`,
        detailEn: `Planned entry (${entryPrice}) is ${Math.abs(levelsAudit.distanceToPlannedEntryPct ?? 0)}% below live price (${currentPrice}) — conditional pullback zone.`,
        sourceValue: entryPrice,
        computedValue: currentPrice,
      });
    }
    if (
      levelsAudit.computedRrTp1 !== null &&
      sourceRr !== null &&
      Math.abs(levelsAudit.computedRrTp1 - sourceRr) > 0.35
    ) {
      checks.push({
        code: 'RR_MISMATCH',
        severity: 'warning',
        titleAr: 'اختلاف طفيف في حساب العائد إلى المخاطرة (R:R)',
        titleEn: 'Risk/Reward Ratio Discrepancy',
        detailAr: `المصدر يعرض ${sourceRr}:1 بينما الحساب المستقل للهدف الأول يعطي ${levelsAudit.computedRrTp1}:1 (يُعرض المصدر كما هو دون تعديل).`,
        detailEn: `Source reports ${sourceRr}:1 while independent TP1 check computes ${levelsAudit.computedRrTp1}:1 (source preserved untouched).`,
        sourceValue: sourceRr,
        computedValue: levelsAudit.computedRrTp1,
      });
    }
    if (levelsAudit.computedRrTp1 !== null && levelsAudit.computedRrTp1 < 1.1) {
      checks.push({
        code: 'LOW_RR_RATIO',
        severity: 'warning',
        titleAr: 'عائد إلى مخاطرة منخفض نسبياً',
        titleEn: 'Low Risk/Reward Ratio (< 1.1:1)',
        detailAr: `نسبة العائد إلى المخاطرة حتى TP1 تبلغ ${levelsAudit.computedRrTp1}:1 فقط.`,
        detailEn: `Reward-to-risk up to TP1 is only ${levelsAudit.computedRrTp1}:1.`,
        computedValue: levelsAudit.computedRrTp1,
      });
    }
  }

  // MTF & engine disagreement
  if (result.earlyDetection?.mtfAligned === false || result.preExplosion?.mtfMatrix?.hasConflict) {
    checks.push({
      code: 'MTF_CONFLICT',
      severity: 'warning',
      titleAr: 'تضارب بين الأطر الزمنية',
      titleEn: 'Multi-Timeframe Conflict',
      detailAr:
        result.earlyDetection?.mtfConflictDetailAr ||
        result.preExplosion?.mtfMatrix?.conflictDetailAr ||
        'الإطار السريع يعطي إشارة صعودية بينما الإطار الأكبر لا يزال ضعيفاً أو هابطاً.',
      detailEn:
        result.earlyDetection?.mtfConflictDetailEn ||
        result.preExplosion?.mtfMatrix?.conflictDetailEn ||
        'Fast timeframe signal conflicts with higher-timeframe structure.',
    });
  }

  const engineVotes = deriveEngineVotes(result);
  const agreeCount = engineVotes.filter((v) => v.stance === 'bullish').length;
  const disagreeCount = engineVotes.filter((v) => v.stance === 'caution_or_bearish').length;
  const unavailableEnginesCount = engineVotes.filter((v) => !v.available).length;

  if (agreeCount >= 2 && disagreeCount >= 2) {
    checks.push({
      code: 'ENGINE_DISAGREEMENT',
      severity: 'warning',
      titleAr: 'انقسام بين محركات الاستراتيجيات',
      titleEn: 'Cross-Engine Disagreement',
      detailAr: `${agreeCount} محركات إيجابية مقابل ${disagreeCount} محركات تحذيرية أو ضعيفة — يتطلب الحذر وعدم التسرع.`,
      detailEn: `${agreeCount} bullish engines vs ${disagreeCount} caution/weak engines — conflicting readings.`,
    });
  }

  // Missing preExplosion or confidence (must stay null, never 0%)
  const preExplosionConfidencePct = finiteOrNull(result.preExplosion?.lifecycle?.confidence);
  if (!result.preExplosion || preExplosionConfidencePct === null) {
    checks.push({
      code: 'MISSING_CONFIDENCE_OR_SUBENGINE',
      severity: 'info',
      titleAr: 'بعض حقول التقييم التفصيلي غير متوفرة',
      titleEn: 'Partial Sub-Engine Data (Unavailable Fields Kept N/A)',
      detailAr: 'نسبة ثقة دورة الحياة أو تفاصيل رادار الانفجار العميق غير متوفرة لهذه العملة وتُعرض كـ N/A بدون تعويض.',
      detailEn: 'Lifecycle confidence or deep pre-explosion payload is unavailable for this symbol and kept explicitly as N/A.',
    });
  }

  // Order book & unusual volume cross-checks
  const takerBuyPct = finiteOrNull(result.preExplosion?.orderFlow?.takerBuyPct ?? result.ignition?.takerBuyPct);
  const cvd20Usd = finiteOrNull(result.preExplosion?.orderFlow?.cvd20Usd);
  const orderbookBuyPct = finiteOrNull(
    result.preExplosion?.orderFlow?.orderBookImbalancePct !== undefined &&
      result.preExplosion?.orderFlow?.orderBookImbalancePct !== null
      ? result.ignition?.orderbookBuyPct ?? null
      : result.ignition?.orderbookBuyPct
  );

  if (result.unusualVolume) {
    const weakTaker = takerBuyPct !== null && takerBuyPct < 49;
    const negativeCvd = cvd20Usd !== null && cvd20Usd < 0;
    const lowLiq = quoteVolume !== null && quoteVolume < 1_000_000;
    if (weakTaker || negativeCvd || lowLiq) {
      checks.push({
        code: 'UNUSUAL_VOLUME_WEAK_CONFIRMATION',
        severity: 'warning',
        titleAr: 'حجم تداول غير اعتيادي بدون تأكيد شراء صافٍ قوي',
        titleEn: 'Unusual Volume Lacks Strong CVD / Taker / Liquidity Support',
        detailAr: 'ظهر تنبيه حجم تداول غير اعتيادي لكن التدفق التراكمي (CVD) أو سيولة الشراء الفورية لا تؤكد اندفاعاً نظيفاً بعد.',
        detailEn: 'Unusual volume flag triggered while CVD, taker buy ratio, or 24h liquidity shows weak confirmation.',
      });
    }
  }

  if (orderbookBuyPct !== null && (orderbookBuyPct === 0 || orderbookBuyPct === 100) && (quoteVolume ?? 0) > 100_000) {
    checks.push({
      code: 'SUSPICIOUS_ORDERBOOK_IMBALANCE',
      severity: 'warning',
      titleAr: 'قراءة اختلال دفتر الأوامر متطرفة (0% أو 100%)',
      titleEn: 'Suspicious Order Book Imbalance Extremum (0% or 100%)',
      detailAr: `اختلال أفضل سعر يظهر ${orderbookBuyPct}% — غالباً يعكس لحظة سيولة ضيقة على رأس الدفتر ولا يُعتمد عليه كحقيقة دائمة.`,
      detailEn: `Top-of-book imbalance reads ${orderbookBuyPct}% — likely a thin-book snapshot anomaly rather than true macro depth.`,
      sourceValue: `${orderbookBuyPct}%`,
    });
  }

  if (result.preExplosion?.orderFlow?.wallTracking?.singleSnapshotWarning) {
    checks.push({
      code: 'SINGLE_SNAPSHOT_WALL_WARNING',
      severity: 'info',
      titleAr: 'لقطة واحدة فقط لجدران السيولة',
      titleEn: 'Single-Snapshot Order Book Wall Warning',
      detailAr: 'لم يتوفر عدد كافٍ من لقطات المراقبة المتتالية لتأكيد ثبات جدران السيولة ضد التلاعب (Spoofing).',
      detailEn: 'Only a single order-book snapshot was observed; wall persistence against spoofing is unverified.',
    });
  }

  if (result.preExplosion?.orderFlow?.wallTracking?.spoofRiskDetected) {
    checks.push({
      code: 'SPOOF_RISK_DETECTED',
      severity: 'critical',
      titleAr: 'اشتباه بجدران سيولة وهمية (Spoofing Risk)',
      titleEn: 'Order Book Spoofing Risk Detected',
      detailAr: 'رُصد اختفاء متكرر لجدران السيولة القريبة — احذر الاعتماد على دعم أو مقاومة الدفتر.',
      detailEn: 'Repeated appearance/disappearance of nearby walls suggests possible spoofing risk.',
    });
  }

  // Optional Investment Outlook / Pre-Pump Multi-Horizon
  let prePumpHorizons: PrePumpHorizonSummary[] | null = null;
  if (result.investmentOutlook?.horizons) {
    const h = result.investmentOutlook.horizons;
    prePumpHorizons = (['1m', '2m', '1y'] as const)
      .map((id) => h[id])
      .filter(Boolean)
      .map((item) => ({
        horizon: item.horizon,
        score: item.score,
        suitabilityAr: item.suitabilityAr,
        suitabilityEn: item.suitabilityEn,
        periodReturnPct: item.periodReturnPct,
        drawdownFromHighPct: item.drawdownFromHighPct,
        emaStructureAligned: item.emaStructureAligned,
      }));
    const volLow = (result.primaryIndicators?.volumeRatio20 ?? 1) < 0.85;
    const h1m = h['1m']?.score ?? 50;
    const h1y = h['1y']?.score ?? 50;
    if (Math.abs(h1m - h1y) >= 30 || volLow) {
      checks.push({
        code: 'PRE_PUMP_HORIZON_CONFLICT',
        severity: 'info',
        titleAr: 'تباين آفاق Pre-Pump متعددة المدة (1M/2M/1Y)',
        titleEn: 'Multi-Horizon (1M/2M/1Y) Divergence or Sub-Average Volume',
        detailAr: `درجة الشهر (${h1m}) تختلف عن درجة السنة (${h1y}) أو أن الحجم اليومي أقل من المتوسط — راجع السياق قبل الحكم.`,
        detailEn: `1M horizon score (${h1m}) diverges from 1Y (${h1y}) or daily volume is below average.`,
      });
    }
  }

  // Strict confirmation truth (never upgrade unconfirmed to confirmed!)
  const originalConfirmed = Boolean(
    result.earlyDetection?.confirmationStatus === 'confirmed' ||
      result.breakout?.phase === 'breakout_confirmed' ||
      result.preExplosion?.lifecycle?.stage === 'Breakout Confirmation'
  );

  // Classify strictly into the 8 required lifecycle states
  let lifecycleStage: CenterLifecycleStage = 'early_watch';
  if (
    result.earlyDetection?.classification === 'Failed Breakout' ||
    result.preBreakout?.phase === 'failed_breakout' ||
    result.preExplosion?.lifecycle?.stage === 'Failed Breakout'
  ) {
    lifecycleStage = 'failed_breakout';
  } else if (isExpired) {
    lifecycleStage = 'expired_signal';
  } else if (
    result.earlyDetection?.classification === 'High Volatility Risk' ||
    result.riskLevel === 'high' && (result.primaryIndicators?.atrPct ?? 0) >= 6.5 ||
    result.breakout?.phase === 'false_breakout_risk'
  ) {
    lifecycleStage = 'high_volatility_risk';
  } else if (originalConfirmed) {
    lifecycleStage = 'confirmed_breakout';
  } else if (
    result.earlyDetection?.classification === 'Near Breakout' ||
    result.preBreakout?.phase === 'near_breakout' ||
    result.preExplosion?.lifecycle?.stage === 'Pre-Breakout' ||
    result.pumpCandidate?.stage === 'imminent_pump_setup'
  ) {
    lifecycleStage = 'near_breakout';
  } else if (
    result.earlyDetection?.classification === 'Building Momentum' ||
    result.preExplosion?.lifecycle?.stage === 'Building Momentum' ||
    result.momentum?.score >= 65
  ) {
    lifecycleStage = 'momentum_building';
  } else if (
    result.preExplosion?.lifecycle?.stage === 'Accumulation' ||
    result.preExplosion?.lifecycle?.stage === 'Compression' ||
    result.preBreakout?.phase === 'compression_only' ||
    result.preBreakout?.phase === 'compression_momentum' ||
    result.pumpCandidate?.stage === 'accumulation_coil'
  ) {
    lifecycleStage = 'accumulation_compression';
  } else {
    lifecycleStage = 'early_watch';
  }

  const hasCriticalDiscrepancy = checks.some((c) => c.severity === 'critical');
  const hasWarningDiscrepancy = checks.some((c) => c.severity === 'warning');
  const originalScore = finiteOrNull(result.totalScore);
  const reliabilityScore = finiteOrNull(result.reliabilityScore);

  // Deterministic A / B / C / REJECT tiering
  let tier: CandidateTier = 'C';
  let tierReasonAr = 'تقييم متوسط أو بانتظار مزيد من المعطيات';
  let tierReasonEn = 'Moderate / unconfirmed setup awaiting additional alignment';

  if (
    lifecycleStage === 'failed_breakout' ||
    lifecycleStage === 'expired_signal' ||
    spotElig.status !== 'eligible' ||
    hasCriticalDiscrepancy
  ) {
    tier = 'REJECT';
    tierReasonAr =
      spotElig.status !== 'eligible'
        ? spotElig.reasonAr
        : hasCriticalDiscrepancy
          ? 'مستبعد من العرض الافتراضي لوجود تعارض حرج في المستويات أو جدران وهمية'
          : lifecycleStage === 'failed_breakout'
            ? 'كسر فاشل مسجل في المحرك الأصلي'
            : 'إشارة منتهية الصلاحية الزمنية بدون تأكيد';
    tierReasonEn =
      spotElig.status !== 'eligible'
        ? spotElig.reasonEn
        : hasCriticalDiscrepancy
          ? 'Rejected from default view due to critical level discrepancy or spoof risk'
          : lifecycleStage === 'failed_breakout'
            ? 'Failed breakout flagged by source engine'
            : 'Expired signal window without confirmation';
  } else if (
    (originalScore ?? 0) >= 74 &&
    (reliabilityScore ?? originalScore ?? 0) >= 68 &&
    levelsAudit.levelsAuditPassed &&
    !hasWarningDiscrepancy &&
    freshnessStatus === 'fresh' &&
    agreeCount >= 3
  ) {
    tier = 'A';
    tierReasonAr = `جودة مبكرة أو مؤكدة عالية: تقييم ${originalScore}/100 وتوافق ${agreeCount} محركات مع سلامة المستويات وحداثة البيانات`;
    tierReasonEn = `High-grade setup: score ${originalScore}/100, ${agreeCount} aligned engines, valid levels, and fresh data`;
  } else if (
    (originalScore ?? 0) >= 58 &&
    levelsAudit.levelsAuditPassed &&
    freshnessStatus !== 'stale'
  ) {
    tier = 'B';
    tierReasonAr = `قائمة مراقبة / مرحلة مبكرة واعدة: تقييم ${originalScore ?? '—'} — ${hasWarningDiscrepancy ? 'تحتوي ملاحظة تباين تتطلب متابعة التأكيد' : 'بانتظار اكتمال شروط التأكيد'}`;
    tierReasonEn = `Early watchlist candidate: score ${originalScore ?? 'N/A'} — ${hasWarningDiscrepancy ? 'has minor warning requiring confirmation' : 'awaiting full confirmation'}`;
  } else {
    tier = 'C';
    tierReasonAr = 'إشارة ضعيفة أو متأخرة أو تحتاج تحديث بيانات';
    tierReasonEn = 'Weak, aging, or incomplete early setup';
  }

  return {
    symbol: result.symbol,
    baseAsset: result.baseAsset,
    price: currentPrice,
    priceChange24hPct: finiteOrNull(result.priceChangePercent),
    quoteVolume24hUsd: quoteVolume,
    binanceUrl: result.binanceUrl,
    discoveredAt: updatedAt,
    updatedAt,
    candleCloseTime,
    confirmationTimestamp: originalConfirmed ? updatedAt : null,
    expirationTimestamp,
    freshnessStatus,
    ageMinutes,
    spotEligibility: spotElig.status,
    spotEligibilityReasonAr: spotElig.reasonAr,
    spotEligibilityReasonEn: spotElig.reasonEn,
    primaryEngineId: primary.engineId,
    primaryEngineNameAr: primary.nameAr,
    primaryEngineNameEn: primary.nameEn,
    timeframe: primary.timeframe,
    confirmTimeframe: result.earlyDetection?.confirmTimeframe || result.mtf?.confirmTimeframe || null,
    originalScore,
    originalReliabilityScore: reliabilityScore,
    originalClassification: result.earlyDetection?.classification || result.gradeEn || 'Unknown',
    originalClassificationAr: result.earlyDetection?.classificationAr || result.gradeAr || 'غير محدد',
    originalStageLabelAr: result.ignition?.stageAr || result.earlyDetection?.classificationAr || '',
    originalStageLabelEn: result.ignition?.stageEn || result.earlyDetection?.classification || '',
    originalConfirmed,
    preExplosionConfidencePct,
    preExplosionScore: finiteOrNull(result.preExplosion?.preExplosionScore),
    earlyDetectionScore: finiteOrNull(result.earlyDetection?.score),
    pumpScore: finiteOrNull(result.pumpCandidate?.score),
    scalpingScore: finiteOrNull(result.scalping?.score),
    scalpingExplosionScore: finiteOrNull(result.scalpingExplosion?.score),
    breakoutScore: finiteOrNull(result.breakout?.score),
    momentumScore: finiteOrNull(result.momentum?.score),
    reboundScore: finiteOrNull(result.explosion?.score),
    mtfScore: finiteOrNull(result.mtf?.score),
    mtfAligned:
      typeof result.earlyDetection?.mtfAligned === 'boolean'
        ? result.earlyDetection.mtfAligned
        : typeof result.mtf?.aligned === 'boolean'
          ? result.mtf.aligned
          : null,
    lifecycleStage,
    tier,
    tierReasonAr,
    tierReasonEn,
    tierIsNonGuaranteeNoteAr:
      'التصنيف والدرجة مقياسان فنيان وصفيان وليسا ضماناً للربح أو حدوث ضخ سعري.',
    tierIsNonGuaranteeNoteEn:
      'Tier & score describe technical structure alignment and never guarantee profit or a future pump.',
    indicators: {
      rsi: finiteOrNull(result.primaryIndicators?.rsi ?? result.earlyDetection?.rsi),
      macdHistogram: finiteOrNull(
        result.primaryIndicators?.macd?.histogram ?? result.earlyDetection?.macdHistogram
      ),
      bbWidthPercentile: finiteOrNull(
        result.preExplosion?.squeeze?.bbWidthPercentile ??
          result.primaryIndicators?.bollinger?.widthPercentile ??
          result.earlyDetection?.bbWidthPercentile
      ),
      atrPct: finiteOrNull(result.primaryIndicators?.atrPct ?? result.earlyDetection?.atrPct),
      emaAligned:
        typeof result.primaryIndicators?.ema9 === 'number' &&
        typeof result.primaryIndicators?.ema21 === 'number' &&
        typeof result.primaryIndicators?.ema50 === 'number'
          ? result.primaryIndicators.ema9 > result.primaryIndicators.ema21 &&
            result.primaryIndicators.ema21 > result.primaryIndicators.ema50
          : null,
      volumeRatio20: finiteOrNull(result.primaryIndicators?.volumeRatio20),
      volumeRatio50: finiteOrNull(result.primaryIndicators?.volumeRatio50),
      unusualVolume: Boolean(result.unusualVolume),
      takerBuyPct,
      tradesSurgeRatio: finiteOrNull(
        result.preExplosion?.orderFlow?.tradesSurgeRatio ?? result.ignition?.tradesSurgeRatio
      ),
      spreadPct: finiteOrNull(result.ignition?.spreadPct),
      orderbookBuyPct,
      cvd20Usd,
      cvd50Usd: finiteOrNull(result.preExplosion?.orderFlow?.cvd50Usd),
      recentDeltaUsd: finiteOrNull(result.preExplosion?.orderFlow?.recentDeltaUsd),
      priceCvdDivergence: result.preExplosion?.orderFlow?.priceCvdDivergence ?? null,
      wallSnapshotsObserved: finiteOrNull(result.preExplosion?.orderFlow?.wallTracking?.snapshotsObserved),
      spoofRiskDetected:
        result.preExplosion?.orderFlow?.wallTracking?.spoofRiskDetected ?? null,
      singleSnapshotWarning:
        result.preExplosion?.orderFlow?.wallTracking?.singleSnapshotWarning ?? null,
    },
    sourceLevels: {
      entryPrice,
      watchZoneLow: finiteOrNull(refs?.watchZoneLow),
      watchZoneHigh: finiteOrNull(refs?.watchZoneHigh),
      stopLoss,
      invalidationLevel,
      tp1,
      tp2,
      tp3,
      riskRewardRatio: sourceRr,
      resistanceLevel,
      supportLevel,
    },
    levelsAudit,
    engineVotes,
    agreeCount,
    disagreeCount,
    unavailableEnginesCount,
    metConditions: result.earlyDetection?.metConditions ? [...result.earlyDetection.metConditions] : [],
    unmetConditions: result.earlyDetection?.unmetConditions
      ? [...result.earlyDetection.unmetConditions]
      : [],
    reasonsAr: [...(result.appearanceReasonsAr || []), ...(result.earlyDetection?.reasonsAr || [])].slice(0, 6),
    reasonsEn: [...(result.appearanceReasonsEn || []), ...(result.earlyDetection?.reasonsEn || [])].slice(0, 6),
    warningsAr: [...(result.negativeFactorsAr || []), ...(result.earlyDetection?.negativeFactorsAr || [])].slice(0, 6),
    warningsEn: [...(result.negativeFactorsEn || []), ...(result.earlyDetection?.negativeFactorsEn || [])].slice(0, 6),
    prePumpHorizons,
    consistencyChecks: checks,
    hasCriticalDiscrepancy,
    hasWarningDiscrepancy,
  };
}

export function deduplicateInternalAlerts(alerts: InternalAlertItem[]): InternalAlertItem[] {
  const seen = new Map<string, InternalAlertItem>();
  for (const item of alerts) {
    const existing = seen.get(item.dedupKey);
    if (!existing || item.timestamp > existing.timestamp) {
      seen.set(item.dedupKey, item);
    }
  }
  return Array.from(seen.values()).sort((a, b) => b.timestamp - a.timestamp);
}
