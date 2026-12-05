import type {
  EarlyDetectionResult,
  IndicatorSnapshot,
  MultiTimeframeResult,
  RiskLevel,
  ScalpingExplosionResult,
  ScorePenalty,
  StrategyEvaluation,
  TechnicalGrade,
  TechnicalReferenceLevels,
} from './types.ts';

export interface UnifiedScoringInput {
  quoteVolume24h: number;
  primaryIndicators: IndicatorSnapshot;
  scalpingExplosion?: ScalpingExplosionResult;
  earlyDetection: EarlyDetectionResult;
  explosion: StrategyEvaluation;
  preBreakout: StrategyEvaluation;
  momentum: StrategyEvaluation;
  scalping: StrategyEvaluation;
  breakout: StrategyEvaluation;
  mtf: MultiTimeframeResult;
}

export interface UnifiedScoringOutput {
  totalScore: number;
  grade: TechnicalGrade;
  gradeAr: string;
  gradeEn: string;
  riskLevel: RiskLevel;
  riskLevelAr: string;
  riskLevelEn: string;
  scoreBreakdown: {
    baseStrategyComponent: number;
    mtfComponent: number;
    volumeMomentumComponent: number;
    volatilityComponent: number;
    penaltiesTotal: number;
  };
  penalties: ScorePenalty[];
  appearanceReasonsAr: string[];
  appearanceReasonsEn: string[];
  negativeFactorsAr: string[];
  negativeFactorsEn: string[];
  referenceLevels: TechnicalReferenceLevels;
}

/**
 * Unified Smart Scoring Engine (0–100)
 * - Evaluates each strategy independently without raw sum inflation.
 * - Prevents duplicate counting of the same indicator across components.
 * - Deducts explicit penalties for MTF conflicts, overextension, false breakouts, and weak liquidity.
 */
export function computeUnifiedScore(
  input: UnifiedScoringInput
): UnifiedScoringOutput {
  const {
    quoteVolume24h,
    primaryIndicators: ind,
    scalpingExplosion,
    earlyDetection,
    explosion,
    preBreakout,
    momentum,
    scalping,
    breakout,
    mtf,
  } = input;

  // 1. Dominant independent strategy strength (up to 45 pts)
  // Using peak strategy + secondary confirmation bonus (prevents stacking identical RSI/MACD points 6 times)
  const strategyScores = [
    scalpingExplosion?.score ?? 0,
    earlyDetection.score,
    preBreakout.score,
    explosion.score,
    momentum.score,
    scalping.score,
    breakout.score,
  ].sort((a, b) => b - a);
  const peakStrategy = strategyScores[0] ?? 0;
  const runnerUp = strategyScores[1] ?? 0;
  const baseStrategyComponent = Math.min(
    45,
    Math.round(peakStrategy * 0.35 + runnerUp * 0.1)
  );

  // 2. Multi-Timeframe Alignment component (up to 25 pts)
  const mtfComponent = Math.min(25, Math.round(mtf.score * 0.25));

  // 3. Volume & Trend Liquidity component (up to 15 pts)
  let volumeMomentumComponent = 0;
  if (ind.volumeRatio20 >= 1.8) volumeMomentumComponent += 9;
  else if (ind.volumeRatio20 >= 1.25) volumeMomentumComponent += 6;
  else if (ind.volumeRatio20 >= 0.95) volumeMomentumComponent += 3;

  if (ind.volumeAccumulating) volumeMomentumComponent += 3;
  if (ind.lastClose > ind.vwap) volumeMomentumComponent += 3;
  volumeMomentumComponent = Math.min(15, volumeMomentumComponent);

  // 4. Volatility Structure component (up to 15 pts)
  // Rewards clean compression or healthy expansion; avoids double-counting RSI/MACD
  let volatilityComponent = 0;
  if (ind.bollinger.widthPercentile <= 30) {
    volatilityComponent += 10; // Coiled pre-move compression
  } else if (ind.atrPct >= 0.25 && ind.atrPct <= 3.0) {
    volatilityComponent += 7; // Healthy tradeable range
  }
  if (ind.convergingStructure) {
    volatilityComponent += 5;
  }
  volatilityComponent = Math.min(15, volatilityComponent);

  // 5. Explicit Deductions / Penalties
  const penalties: ScorePenalty[] = [];

  // Conflicting signals (e.g. MTF conflict or simultaneous bearish breakdown)
  if (!mtf.aligned && mtf.conflictSummaryEn.startsWith('Conflict')) {
    penalties.push({
      key: 'mtf_conflict',
      deduction: 12,
      reasonAr: 'تعارض الاتجاه بين الإطار الرئيسي وإطار التأكيد',
      reasonEn: 'Directional conflict between primary and confirmation timeframes',
    });
  }

  // Overextension / excessive stretch
  if (ind.rsi > 76 || ind.atrPct > 5.0) {
    penalties.push({
      key: 'overextension',
      deduction: 10,
      reasonAr: 'ارتفاع مفرط في RSI أو التذبذب يرفع مخاطر التصحيح',
      reasonEn: 'Overextended RSI or extreme volatility raises pullback risk',
    });
  }

  // Failed breakout / false breakout warning
  if (
    earlyDetection.classification === 'Failed Breakout' ||
    breakout.phase === 'false_breakout_risk'
  ) {
    penalties.push({
      key: 'false_breakout',
      deduction: 12,
      reasonAr: 'رصد علامات اختراق فاشل أو عودة داخل النطاق',
      reasonEn: 'False breakout warning or return inside range detected',
    });
  }

  // Weak liquidity penalty (< $600K 24h quote volume)
  if (quoteVolume24h < 600_000) {
    penalties.push({
      key: 'low_liquidity',
      deduction: 10,
      reasonAr: 'سيولة 24 ساعة منخفضة (< 600K USDT) قد تزيد الانزلاق',
      reasonEn: 'Low 24h liquidity (< $600K USDT) increases slippage risk',
    });
  }

  const penaltiesTotal = penalties.reduce((sum, p) => sum + p.deduction, 0);
  const rawTotal =
    baseStrategyComponent +
    mtfComponent +
    volumeMomentumComponent +
    volatilityComponent -
    penaltiesTotal;
  const totalScore = Math.max(0, Math.min(100, rawTotal));

  let grade: TechnicalGrade = 'weak_signal';
  let gradeAr = 'إشارة ضعيفة';
  let gradeEn = 'Weak Signal';

  if (totalScore >= 90) {
    grade = 'very_high_alignment';
    gradeAr = 'توافق فني مرتفع جداً';
    gradeEn = 'Very High Technical Alignment';
  } else if (totalScore >= 80) {
    grade = 'high_alignment';
    gradeAr = 'توافق مرتفع';
    gradeEn = 'High Alignment';
  } else if (totalScore >= 70) {
    grade = 'strong_watch';
    gradeAr = 'مراقبة قوية';
    gradeEn = 'Strong Watch';
  } else if (totalScore >= 60) {
    grade = 'watch';
    gradeAr = 'مراقبة';
    gradeEn = 'Watch';
  }

  // Risk assessment
  let riskScore = 0;
  if (ind.atrPct > 3.8) riskScore += 2;
  else if (ind.atrPct > 2.2) riskScore += 1;
  if (quoteVolume24h < 1_000_000) riskScore += 2;
  if (penalties.length >= 2) riskScore += 2;
  else if (penalties.length === 1) riskScore += 1;

  let riskLevel: RiskLevel = 'low';
  let riskLevelAr = 'منخفضة نسبياً';
  let riskLevelEn = 'Relatively Low';
  if (riskScore >= 4) {
    riskLevel = 'high';
    riskLevelAr = 'مرتفعة';
    riskLevelEn = 'High';
  } else if (riskScore >= 2) {
    riskLevel = 'medium';
    riskLevelAr = 'متوسطة';
    riskLevelEn = 'Medium';
  }

  // Aggregate unique appearance reasons & negative factors
  const reasonsArSet = new Set<string>();
  const reasonsEnSet = new Set<string>();
  const negArSet = new Set<string>();
  const negEnSet = new Set<string>();

  const rankedStrats = [
    { evalObj: explosion, nameAr: 'الانفجارات/الارتداد', nameEn: 'Explosion/Rebound' },
    { evalObj: preBreakout, nameAr: 'ما قبل الاختراق', nameEn: 'Pre-Breakout' },
    { evalObj: momentum, nameAr: 'الزخم', nameEn: 'Momentum' },
    { evalObj: scalping, nameAr: 'السكالبينج', nameEn: 'Scalping' },
    { evalObj: breakout, nameAr: 'الاختراق', nameEn: 'Breakout' },
  ].sort((a, b) => b.evalObj.score - a.evalObj.score);

  if (scalpingExplosion && scalpingExplosion.score >= 55) {
    reasonsArSet.add(
      `سكالبينغ قيد الانفجار (${scalpingExplosion.timeframe}): ${scalpingExplosion.phaseAr} (${scalpingExplosion.score}/100)`
    );
    reasonsEnSet.add(
      `Scalping Expansion (${scalpingExplosion.timeframe}): ${scalpingExplosion.phaseEn} (${scalpingExplosion.score}/100)`
    );
    for (const n of scalpingExplosion.negativeFactorsAr) negArSet.add(n);
    for (const n of scalpingExplosion.negativeFactorsEn) negEnSet.add(n);
  }
  if (earlyDetection.score >= 55) {
    reasonsArSet.add(
      `محرك الكشف المبكر: ${earlyDetection.classificationAr} (${earlyDetection.score}/100)`
    );
    reasonsEnSet.add(
      `Early Detection: ${earlyDetection.classification} (${earlyDetection.score}/100)`
    );
  }
  for (const item of rankedStrats.slice(0, 2)) {
    if (item.evalObj.score >= 45) {
      reasonsArSet.add(
        `${item.nameAr}: ${item.evalObj.phaseAr} (${item.evalObj.score}/100)`
      );
      reasonsEnSet.add(
        `${item.nameEn}: ${item.evalObj.phaseEn} (${item.evalObj.score}/100)`
      );
    }
    for (const n of item.evalObj.negativeFactorsAr) negArSet.add(n);
    for (const n of item.evalObj.negativeFactorsEn) negEnSet.add(n);
  }
  for (const r of earlyDetection.reasonsAr.slice(0, 2)) reasonsArSet.add(r);
  for (const r of earlyDetection.reasonsEn.slice(0, 2)) reasonsEnSet.add(r);
  for (const n of earlyDetection.negativeFactorsAr) negArSet.add(n);
  for (const n of earlyDetection.negativeFactorsEn) negEnSet.add(n);
  for (const p of penalties) {
    negArSet.add(p.reasonAr);
    negEnSet.add(p.reasonEn);
  }

  // Mathematical technical reference levels (ATR & structure-derived, NON-advisory)
  const closedCandlePrice = ind.lastClose;
  const atrSafe = Math.max(ind.atr, closedCandlePrice * 0.004);

  const isScalpDominant =
    (scalpingExplosion?.score ?? 0) >=
      Math.max(preBreakout.score, explosion.score, momentum.score) ||
    scalping.score >=
      Math.max(preBreakout.score, explosion.score, momentum.score);

  let watchZoneLow: number;
  let watchZoneHigh: number;

  if (isScalpDominant) {
    const anchors = [ind.ema9, ind.ema21, ind.vwap]
      .filter((v) => Number.isFinite(v) && v > 0)
      .sort((a, b) => a - b);
    const midAnchor = anchors.length
      ? anchors[Math.floor(anchors.length / 2)]
      : closedCandlePrice;
    watchZoneLow = Math.max(
      0,
      Math.min(midAnchor, closedCandlePrice - atrSafe * 0.25)
    );
    watchZoneHigh = Math.max(midAnchor, closedCandlePrice);
  } else if (explosion.score >= preBreakout.score && Number.isFinite(ind.bollinger.lower)) {
    watchZoneLow = Math.max(0, Math.min(closedCandlePrice, ind.bollinger.lower));
    watchZoneHigh = Math.max(closedCandlePrice, ind.bollinger.lower);
  } else {
    watchZoneLow = Math.max(
      0,
      Math.min(closedCandlePrice, ind.ema21 || closedCandlePrice) - atrSafe * 0.2
    );
    watchZoneHigh = Math.max(
      closedCandlePrice,
      ind.ema9 || closedCandlePrice
    );
  }

  const entryPrice = (watchZoneLow + watchZoneHigh) / 2;
  const maxStop = Math.max(0, entryPrice - atrSafe * 1.0);
  const minStop = Math.max(0, entryPrice - atrSafe * 1.65);
  const structuralStop =
    Number.isFinite(ind.support) && ind.support > 0
      ? ind.support * 0.996
      : maxStop;
  const stopLoss = Math.max(minStop, Math.min(structuralStop, maxStop));
  const invalidationLevel = stopLoss;
  const riskDist = Math.max(1e-12, entryPrice - stopLoss);
  const tp1 = entryPrice + Math.max(atrSafe * 1.15, riskDist * 1.1);
  const tp2 = entryPrice + Math.max(atrSafe * 2.15, riskDist * 1.85);
  const tp3 = entryPrice + Math.max(atrSafe * 3.2, riskDist * 2.75);
  const riskRewardRatio = Number(((tp2 - entryPrice) / riskDist).toFixed(2));
  const upperRef1 = tp1;
  const upperRef2 = tp2;
  const lowerRef1 = Math.max(0, ind.support);

  return {
    totalScore,
    grade,
    gradeAr,
    gradeEn,
    riskLevel,
    riskLevelAr,
    riskLevelEn,
    scoreBreakdown: {
      baseStrategyComponent,
      mtfComponent,
      volumeMomentumComponent,
      volatilityComponent,
      penaltiesTotal,
    },
    penalties,
    appearanceReasonsAr: Array.from(reasonsArSet),
    appearanceReasonsEn: Array.from(reasonsEnSet),
    negativeFactorsAr: Array.from(negArSet),
    negativeFactorsEn: Array.from(negEnSet),
    referenceLevels: {
      closedCandlePrice,
      entryPrice,
      watchZoneLow,
      watchZoneHigh,
      stopLoss,
      invalidationLevel,
      tp1,
      tp2,
      tp3,
      riskRewardRatio,
      upperRef1,
      upperRef2,
      lowerRef1,
    },
  };
}

export interface SignalReliabilityInput {
  totalScore: number;
  quoteVolume24h: number;
  riskLevel: RiskLevel;
  riskRewardRatio: number;
  rsi: number;
  mtfAligned: boolean;
  mtfScore: number;
  failedBreakout: boolean;
  alignedStrategiesCount?: number;
  takerBuyPct?: number;
  spreadPct?: number | null;
  lateChasing?: boolean;
}

export interface SignalReliabilityOutput {
  reliabilityScore: number;
  reliabilityTier: 'elite_dependable' | 'strong_verified' | 'moderate_watch' | 'high_risk';
  reliabilityLabelAr: string;
  reliabilityLabelEn: string;
}

/**
 * Computes an objective 0–100 Signal Reliability / Dependability Index based on:
 * - Multi-strategy alignment (alignedStrategiesCount)
 * - Higher timeframe (MTF) confirmation
 * - Deep spot liquidity + tight bid-ask spread
 * - Real buyer order-flow dominance (Taker Buy %)
 * - Clean Risk-Reward ratio & absence of late chasing / false breakout traps
 */
export function computeSignalReliability(
  input: SignalReliabilityInput
): SignalReliabilityOutput {
  let score = input.totalScore * 0.45; // Up to 45 pts from core unified strength

  const aligned = input.alignedStrategiesCount ?? 0;
  score += Math.min(20, aligned * 3.5); // Up to 20 pts from 6+/8 strategy agreement

  if (input.mtfAligned) {
    score += 14;
    if (input.mtfScore >= 75) score += 4;
  } else if (input.mtfScore < 45) {
    score -= 8; // Penalize genuine higher-timeframe bearish conflict only
  }

  if (input.quoteVolume24h >= 25_000_000) score += 10;
  else if (input.quoteVolume24h >= 5_000_000) score += 7;
  else if (input.quoteVolume24h >= 1_000_000) score += 4;
  else if (input.quoteVolume24h < 500_000) score -= 12;

  const taker = input.takerBuyPct ?? 50;
  if (taker >= 55) score += 10;
  else if (taker >= 51.5) score += 6;
  else if (taker >= 48.5) score += 2;
  else if (taker < 46) score -= 8;

  if (input.spreadPct !== null && input.spreadPct !== undefined) {
    if (input.spreadPct <= 0.08) score += 4;
    else if (input.spreadPct <= 0.18) score += 2;
    else if (input.spreadPct > 0.35) score -= 6;
  }

  if (input.riskRewardRatio >= 2.0) score += 6;
  else if (input.riskRewardRatio >= 1.5) score += 4;
  else if (input.riskRewardRatio < 1.25) score -= 8;

  if (input.riskLevel === 'low') score += 5;
  else if (input.riskLevel === 'high') score -= 18;

  if (input.lateChasing || input.failedBreakout || input.rsi > 77) {
    score -= 24;
  }

  const reliabilityScore = Math.max(0, Math.min(100, Math.round(score)));
  const hazard = input.lateChasing || input.failedBreakout || input.riskLevel === 'high';

  let reliabilityTier: SignalReliabilityOutput['reliabilityTier'] = 'moderate_watch';
  let reliabilityLabelAr = 'مراقبة متوسطة';
  let reliabilityLabelEn = 'Moderate Watch';

  if (reliabilityScore >= 78 && !hazard) {
    reliabilityTier = 'elite_dependable';
    reliabilityLabelAr = 'الأكثر نجاحاً واعتمادية';
    reliabilityLabelEn = 'Elite High-Reliability';
  } else if (reliabilityScore >= 65 && !hazard) {
    reliabilityTier = 'strong_verified';
    reliabilityLabelAr = 'قوي وموثوق';
    reliabilityLabelEn = 'Strong & Dependable';
  } else if (reliabilityScore < 48 || hazard) {
    reliabilityTier = 'high_risk';
    reliabilityLabelAr = 'مخاطر مرتفعة';
    reliabilityLabelEn = 'Elevated Risk';
  }

  return {
    reliabilityScore,
    reliabilityTier,
    reliabilityLabelAr,
    reliabilityLabelEn,
  };
}

export interface SortableScanLike {
  reliabilityTier?: string;
  reliabilityScore?: number;
  totalScore: number;
  quoteVolume: number;
  riskLevel?: RiskLevel;
  ignition?: {
    score: number;
    alignedStrategiesCount: number;
    stage?: string;
  };
  earlyDetection?: {
    classification?: string;
  };
}

export type SetupGlowTier = 'elite' | 'verified' | 'none';

export function getSetupGlowTier(item: {
  reliabilityTier?: string;
  reliabilityScore?: number;
  totalScore: number;
  riskLevel?: RiskLevel;
  ignition?: { stage?: string };
  earlyDetection?: { classification?: string };
}): SetupGlowTier {
  const rel = item.reliabilityScore ?? item.totalScore;
  const hazard =
    item.riskLevel === 'high' ||
    item.ignition?.stage === 'late_chasing' ||
    item.earlyDetection?.classification === 'Failed Breakout';

  if (hazard) return 'none';
  if (item.reliabilityTier === 'elite_dependable' || rel >= 78) {
    return 'elite';
  }
  if (item.reliabilityTier === 'strong_verified' || rel >= 65) {
    return 'verified';
  }
  return 'none';
}

export function getImportanceRank(item: SortableScanLike): number {
  const tier = getSetupGlowTier(item);
  if (tier === 'elite') return 2;
  if (tier === 'verified') return 1;
  return 0;
}

/**
 * Strict descending order:
 * 1) Importance tier first (Elite High-Importance -> Verified Medium-Importance -> Standard)
 * 2) Most reliable / highest success-probability setups second
 * 3) Strongest unified score third
 * 4) Most aligned strategies / ignition confluence fourth
 * 5) Deepest 24h liquidity fifth
 */
export function compareSignalsDescending(
  a: SortableScanLike,
  b: SortableScanLike
): number {
  const impDiff = getImportanceRank(b) - getImportanceRank(a);
  if (impDiff !== 0) return impDiff;

  const relDiff = (b.reliabilityScore ?? b.totalScore) - (a.reliabilityScore ?? a.totalScore);
  if (relDiff !== 0) return relDiff;

  const scoreDiff = b.totalScore - a.totalScore;
  if (scoreDiff !== 0) return scoreDiff;

  const stratDiff =
    (b.ignition?.alignedStrategiesCount ?? 0) -
    (a.ignition?.alignedStrategiesCount ?? 0);
  if (stratDiff !== 0) return stratDiff;

  const igDiff = (b.ignition?.score ?? 0) - (a.ignition?.score ?? 0);
  if (igDiff !== 0) return igDiff;

  return b.quoteVolume - a.quoteVolume;
}

export interface EntryProximitySortable extends SortableScanLike {
  price: number;
  referenceLevels?: {
    entryPrice: number;
    stopLoss: number;
    tp1: number;
  };
  pumpCandidate?: {
    distanceToBreakoutPct: number;
    alreadyExtended?: boolean;
  };
  scalpingExplosion?: {
    phase?: string;
    score?: number;
  };
  ignition?: {
    score: number;
    alignedStrategiesCount: number;
    stage?: string;
    distanceToEntryPct?: number;
    ladderPhase?: string;
  };
  earlyDetection?: {
    classification?: string;
    score?: number;
  };
  primaryIndicators?: {
    rsi: number;
  };
}

export function getEntryProximityInfo(coin: EntryProximitySortable): {
  signedPct: number;
  absPct: number;
  isInEntryZone: boolean;
  isChasingOrFailed: boolean;
} {
  const rawSigned =
    typeof coin.ignition?.distanceToEntryPct === 'number' &&
    Number.isFinite(coin.ignition.distanceToEntryPct)
      ? coin.ignition.distanceToEntryPct
      : coin.referenceLevels?.entryPrice && coin.price > 0
        ? ((coin.price - coin.referenceLevels.entryPrice) / coin.referenceLevels.entryPrice) * 100
        : coin.pumpCandidate?.distanceToBreakoutPct ?? 0;

  const signedPct = Number(rawSigned.toFixed(2));
  const absPct = Math.abs(signedPct);
  const isInEntryZone =
    coin.ignition?.ladderPhase === 'in_entry_zone' || absPct <= 0.65;
  const isChasingOrFailed =
    coin.ignition?.stage === 'late_chasing' ||
    coin.pumpCandidate?.alreadyExtended === true ||
    coin.scalpingExplosion?.phase === 'overextended_exhaustion' ||
    coin.earlyDetection?.classification === 'Failed Breakout' ||
    (coin.primaryIndicators?.rsi ?? 50) >= 75;

  return {
    signedPct,
    absPct,
    isInEntryZone,
    isChasingOrFailed,
  };
}

/**
 * Sorts opportunities by closeness to entry zone (closest-to-enter first):
 * 1) Non-chasing / non-failed setups ahead of overextended/failed setups
 * 2) Tier readiness (In-entry-zone / Pre-ignition / Ignition ready first)
 * 3) Smallest absolute percentage distance to ideal entry price
 * 4) Higher reliability & unified score
 */
export function compareByEntryProximity(
  a: EntryProximitySortable,
  b: EntryProximitySortable
): number {
  const pa = getEntryProximityInfo(a);
  const pb = getEntryProximityInfo(b);

  if (pa.isChasingOrFailed !== pb.isChasingOrFailed) {
    return pa.isChasingOrFailed ? 1 : -1;
  }

  if (pa.isInEntryZone !== pb.isInEntryZone) {
    return pa.isInEntryZone ? -1 : 1;
  }

  const distDiff = pa.absPct - pb.absPct;
  if (Math.abs(distDiff) > 0.15) return distDiff;

  return compareSignalsDescending(a, b);
}


