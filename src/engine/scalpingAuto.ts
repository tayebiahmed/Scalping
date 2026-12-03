import type {
  PaperAutoStrategyMode,
  PaperScalpingTimeframe,
  PaperStrategyOpportunity,
  PaperStrategyPillar,
  ScalpingExplosionResult,
  StrategyEvaluation,
  Timeframe,
  UnifiedScanResult,
} from './types.ts';

export interface PaperScalpingSetup {
  timeframe: PaperScalpingTimeframe;
  score: number;
  explosionScore: number;
  combinedScore: number;
}

/**
 * Conservative confluence gate for virtual scalping.
 * It intentionally prefers fewer, better-documented candidates over forcing trades.
 * Scores are filters, never a prediction or guarantee of profit.
 */
export function selectBestPaperScalpingSetup(
  result: Pick<
    UnifiedScanResult,
    | 'scalpingByTimeframe'
    | 'scalpingExplosionByTimeframe'
    | 'reliabilityScore'
    | 'riskLevel'
    | 'ignition'
    | 'mtf'
    | 'quoteVolume'
    | 'preExplosion'
  >
): PaperScalpingSetup | null {
  if ((result.reliabilityScore ?? 0) < 75) return null;
  if (result.riskLevel === 'high') return null;
  if (!result.mtf.aligned) return null;

  // Liquidity and order-flow guards help avoid thin or easily distorted markets.
  if (!Number.isFinite(result.quoteVolume) || result.quoteVolume < 1_000_000) return null;
  if (result.ignition.stage !== 'ignition_entry' && result.ignition.stage !== 'pre_ignition')
    return null;
  if (result.ignition.alignedStrategiesCount < 2) return null;
  if (result.ignition.takerBuyPct < 50) return null;
  if (result.ignition.spreadPct !== null && result.ignition.spreadPct > 0.15) return null;
  if (
    result.ignition.orderbookBuyPct !== null &&
    result.ignition.orderbookBuyPct !== undefined &&
    result.ignition.orderbookBuyPct < 48
  )
    return null;
  if (result.preExplosion) {
    // The deeper structure layer is optional for legacy scans, but if present
    // it must be complete, based on closed candles, and not conflict with MTF.
    if (result.preExplosion.dataQuality !== 'complete') return null;
    if (!result.preExplosion.closedCandlesOnly) return null;
    if (result.preExplosion.mtfMatrix.hasConflict) return null;
    if (result.preExplosion.mtfMatrix.alignmentScore < 55) return null;
  }
  if (result.ignition.tradesSurgeRatio < 1.05) return null;
  if (
    result.ignition.prevTakerBuyPct > 0 &&
    result.ignition.takerBuyPct + 1 < result.ignition.prevTakerBuyPct
  )
    return null;

  const allowed: PaperScalpingTimeframe[] = ['3m', '5m', '15m'];
  const setups: PaperScalpingSetup[] = [];
  for (const timeframe of allowed) {
    const scalp: StrategyEvaluation | undefined = result.scalpingByTimeframe?.[timeframe];
    const impulse: ScalpingExplosionResult | undefined =
      result.scalpingExplosionByTimeframe?.[timeframe];
    if (!scalp || !impulse) continue;
    if (scalp.timeframe !== timeframe || impulse.timeframe !== timeframe) continue;
    if (scalp.score < 80 || impulse.score < 72) continue;
    if (impulse.phase !== 'ignition_starting' && impulse.phase !== 'exploding_now') continue;
    if (scalp.metConditions.length < 5) continue;
    // Require a genuine, not-overheated impulse with positive momentum and volume expansion.
    if (impulse.volumeSurgeRatio < 1.15 || impulse.impulseAtrMultiple < 0.4) continue;
    if (impulse.rsi < 48 || impulse.rsi > 75 || impulse.macdHistogram <= 0) continue;
    if (!impulse.brokeMicroResistance && !impulse.brokeUpperBand) continue;
    const combinedScore = Math.round(scalp.score * 0.6 + impulse.score * 0.4);
    setups.push({ timeframe, score: scalp.score, explosionScore: impulse.score, combinedScore });
  }
  return setups.sort((a, b) => b.combinedScore - a.combinedScore || b.score - a.score)[0] ?? null;
}

export interface ExtractOpportunitiesOptions {
  mode?: PaperAutoStrategyMode;
  minScore?: number;
  openSymbols?: Set<string>;
  cooldownLastAtBySymbol?: Map<string, number>;
  cooldownMs?: number;
  nowMs?: number;
  limit?: number;
}

interface CandidateStrategyPick {
  strategyKey: string;
  labelAr: string;
  labelEn: string;
  timeframe: Timeframe;
  score: number;
  reasonAr: string;
  reasonEn: string;
}

function isLeveragedTokenSymbol(symbol: string): boolean {
  const s = symbol.toUpperCase();
  return (
    s.endsWith('UPUSDT') ||
    s.endsWith('DOWNUSDT') ||
    s.endsWith('BULLUSDT') ||
    s.endsWith('BEARUSDT')
  );
}

function pickBestStrategyForResult(
  result: UnifiedScanResult,
  mode: PaperAutoStrategyMode
): CandidateStrategyPick | null {
  const candidates: CandidateStrategyPick[] = [];

  const strictScalp = selectBestPaperScalpingSetup(result);
  if (strictScalp) {
    candidates.push({
      strategyKey: 'scalpingExplosion',
      labelAr: 'سكالبينغ انفجاري فوري',
      labelEn: 'Scalping Explosion',
      timeframe: strictScalp.timeframe,
      score: strictScalp.combinedScore,
      reasonAr: result.scalpingExplosion?.reasonsAr?.[0] || result.scalping.reasonsAr?.[0] || 'اندفاع سيولة وتوافق سكالبينغ',
      reasonEn: result.scalpingExplosion?.reasonsEn?.[0] || result.scalping.reasonsEn?.[0] || 'Liquidity surge & scalping confluence',
    });
  }

  if (mode === 'scalping_strict') {
    return candidates[0] ?? null;
  }

  // Pre-Explosion Radar / Pre-Breakout candidate
  const preScore = Math.max(
    result.preExplosion?.preExplosionScore ?? 0,
    result.preBreakout?.score ?? 0
  );
  if (preScore >= 55) {
    candidates.push({
      strategyKey: 'preExplosion',
      labelAr: 'رادار ما قبل الانفجار',
      labelEn: 'Pre-Explosion Radar',
      timeframe: result.preBreakout.timeframe,
      score: preScore,
      reasonAr:
        result.preExplosion?.lifecycle?.transitionReasonAr ||
        result.preExplosion?.accumulation?.reasonsAr?.[0] ||
        result.preBreakout.reasonsAr?.[0] ||
        'انضغاط سعري وتراكم سيولة قبل الاختراق',
      reasonEn:
        result.preExplosion?.lifecycle?.transitionReasonEn ||
        result.preExplosion?.accumulation?.reasonsEn?.[0] ||
        result.preBreakout.reasonsEn?.[0] ||
        'Volatility compression & pre-breakout accumulation',
    });
  }

  if (mode === 'pre_explosion') {
    return candidates
      .filter((c) => c.strategyKey === 'preExplosion' || c.strategyKey === 'scalpingExplosion')
      .sort((a, b) => b.score - a.score)[0] ?? null;
  }

  // Breakout & Momentum candidates
  if (result.breakout.score >= 55 && result.breakout.phase !== 'false_breakout_risk') {
    candidates.push({
      strategyKey: 'breakout',
      labelAr: 'اختراق مؤكد',
      labelEn: 'Confirmed Breakout',
      timeframe: result.breakout.timeframe,
      score: result.breakout.score,
      reasonAr: result.breakout.reasonsAr?.[0] || result.breakout.phaseAr,
      reasonEn: result.breakout.reasonsEn?.[0] || result.breakout.phaseEn,
    });
  }

  if (result.momentum.score >= 55) {
    candidates.push({
      strategyKey: 'momentum',
      labelAr: 'زخم صاعد متوافق',
      labelEn: 'Momentum Surge',
      timeframe: result.momentum.timeframe,
      score: result.momentum.score,
      reasonAr: result.momentum.reasonsAr?.[0] || result.momentum.phaseAr,
      reasonEn: result.momentum.reasonsEn?.[0] || result.momentum.phaseEn,
    });
  }

  if (mode === 'breakout_momentum') {
    return candidates
      .filter((c) => c.strategyKey === 'breakout' || c.strategyKey === 'momentum')
      .sort((a, b) => b.score - a.score)[0] ?? null;
  }

  if ((result.scalpingExplosion?.score ?? 0) >= 60) {
    candidates.push({
      strategyKey: 'scalpingExplosion',
      labelAr: 'سكالبينغ انفجاري',
      labelEn: 'Scalping Explosion',
      timeframe: result.scalpingExplosion.timeframe,
      score: result.scalpingExplosion.score,
      reasonAr: result.scalpingExplosion.reasonsAr?.[0] || result.scalpingExplosion.phaseAr,
      reasonEn: result.scalpingExplosion.reasonsEn?.[0] || result.scalpingExplosion.phaseEn,
    });
  }

  if (
    result.earlyDetection.score >= 58 &&
    result.earlyDetection.classification !== 'Failed Breakout'
  ) {
    candidates.push({
      strategyKey: 'earlyDetection',
      labelAr: 'الكشف المبكر والتجميع',
      labelEn: 'Early Accumulation',
      timeframe: result.earlyDetection.timeframe,
      score: result.earlyDetection.score,
      reasonAr: result.earlyDetection.reasonsAr?.[0] || result.earlyDetection.classification,
      reasonEn: result.earlyDetection.reasonsEn?.[0] || result.earlyDetection.classification,
    });
  }

  return candidates.sort((a, b) => b.score - a.score)[0] ?? null;
}

function buildSpotPillars(
  r: UnifiedScanResult,
  riskRewardRatio: number,
  expectedTp1Pct: number,
  riskPct: number
): PaperStrategyPillar[] {
  const mtfAligned = Boolean(r.mtf?.aligned) && !(r.preExplosion?.mtfMatrix?.hasConflict);
  const volM = Number((r.quoteVolume / 1_000_000).toFixed(1));
  const spread = r.ignition?.spreadPct;
  const liquidityOk =
    Number.isFinite(r.quoteVolume) &&
    r.quoteVolume >= 1_000_000 &&
    (spread === null || spread === undefined || spread <= 0.2);

  const takerPct = Number((r.ignition?.takerBuyPct ?? 50).toFixed(1));
  const obPct = r.ignition?.orderbookBuyPct;
  const orderFlowOk =
    takerPct >= 51 &&
    (obPct === null || obPct === undefined || obPct >= 48);

  const aligned = r.ignition?.alignedStrategiesCount ?? 0;
  const totalStrats = r.ignition?.totalStrategies ?? 7;
  const confluenceOk = aligned >= 2;

  const reliability = Math.round(r.reliabilityScore ?? r.totalScore ?? 0);
  const safetyOk =
    reliability >= 70 &&
    r.riskLevel !== 'high' &&
    r.ignition?.stage !== 'late_chasing' &&
    r.earlyDetection?.classification !== 'Failed Breakout';

  const rrOk = riskRewardRatio >= 1.2 && riskPct > 0 && expectedTp1Pct > 0;

  return [
    {
      key: 'mtf',
      labelAr: 'توافق الأطر الزمنية',
      labelEn: 'MTF Alignment',
      passed: mtfAligned,
      detail: mtfAligned
        ? `${r.preExplosion?.mtfMatrix?.alignmentScore ?? 80}%`
        : 'Conflict',
    },
    {
      key: 'liquidity',
      labelAr: 'سيولة Spot والسبريد',
      labelEn: 'Spot Liquidity',
      passed: liquidityOk,
      detail: `$${volM}M · ${spread !== null && spread !== undefined ? `${spread.toFixed(2)}%` : 'OK'}`,
    },
    {
      key: 'orderflow',
      labelAr: 'سيولة الشراء والعمق',
      labelEn: 'Buyer Flow',
      passed: orderFlowOk,
      detail: `Buy ${takerPct}%`,
    },
    {
      key: 'confluence',
      labelAr: 'توافق الاستراتيجيات',
      labelEn: 'Strategy Sync',
      passed: confluenceOk,
      detail: `${aligned}/${totalStrats}`,
    },
    {
      key: 'safety',
      labelAr: 'الموثوقية والمخاطرة',
      labelEn: 'Safety Gate',
      passed: safetyOk,
      detail: `Rel ${reliability}%`,
    },
    {
      key: 'rr',
      labelAr: 'العائد مقابل الوقف',
      labelEn: 'Spot Risk/Reward',
      passed: rrOk,
      detail: `1:${riskRewardRatio.toFixed(1)}`,
    },
  ];
}

/**
 * Extracts and ranks the strongest Spot trading opportunities across all scanner analyses.
 */
export function extractTopStrategyOpportunities(
  results: UnifiedScanResult[],
  options: ExtractOpportunitiesOptions = {}
): PaperStrategyOpportunity[] {
  const mode: PaperAutoStrategyMode = options.mode ?? 'smart_confluence';
  const minScore = options.minScore ?? 72;
  const openSymbols = options.openSymbols ?? new Set<string>();
  const cooldownMap = options.cooldownLastAtBySymbol ?? new Map<string, number>();
  const cooldownMs = options.cooldownMs ?? 300_000;
  const nowMs = options.nowMs ?? Date.now();
  const limit = options.limit ?? 24;

  const list: PaperStrategyOpportunity[] = [];

  for (const r of results) {
    if (!r || !Number.isFinite(r.price) || r.price <= 0) continue;
    if (!r.symbol?.endsWith('USDT') || isLeveragedTokenSymbol(r.symbol)) continue;

    const pick = pickBestStrategyForResult(r, mode);
    if (!pick) continue;

    const refs = r.referenceLevels;
    const entryPrice = refs?.entryPrice && refs.entryPrice > 0 ? refs.entryPrice : r.price;
    const stopLoss =
      refs?.stopLoss && refs.stopLoss > 0 && refs.stopLoss < entryPrice
        ? refs.stopLoss
        : Number((entryPrice * 0.985).toFixed(8));
    const tp1 =
      refs?.tp1 && refs.tp1 > entryPrice
        ? refs.tp1
        : Number((entryPrice * 1.02).toFixed(8));
    const tp2 =
      refs?.tp2 && refs.tp2 > tp1
        ? refs.tp2
        : Number((tp1 * 1.015).toFixed(8));
    const tp3 =
      refs?.tp3 && refs.tp3 > tp2
        ? refs.tp3
        : Number((tp2 * 1.02).toFixed(8));

    const reliability = Math.round(r.reliabilityScore ?? r.totalScore ?? pick.score);
    const alignedCount = r.ignition?.alignedStrategiesCount ?? 0;
    const totalStrategies = r.ignition?.totalStrategies ?? 7;

    const expectedTp1Pct = Number((((tp1 - entryPrice) / entryPrice) * 100).toFixed(2));
    const expectedTp3Pct = Number((((tp3 - entryPrice) / entryPrice) * 100).toFixed(2));
    const riskPct = Number((((entryPrice - stopLoss) / entryPrice) * 100).toFixed(2));
    const riskRewardRatio =
      refs?.riskRewardRatio && Number.isFinite(refs.riskRewardRatio)
        ? Number(refs.riskRewardRatio.toFixed(2))
        : riskPct > 0
          ? Number((expectedTp1Pct / riskPct).toFixed(2))
          : 1.5;

    const pillars = buildSpotPillars(r, riskRewardRatio, expectedTp1Pct, riskPct);
    const passedPillarsCount = pillars.filter((p) => p.passed).length;

    const compositeScore = Math.min(
      100,
      Math.round(
        pick.score * 0.44 +
          (r.totalScore ?? pick.score) * 0.26 +
          reliability * 0.22 +
          (alignedCount >= 3 ? 4 : alignedCount >= 2 ? 2 : 0) +
          (passedPillarsCount === pillars.length ? 4 : 0)
      )
    );

    let eligibilityState: PaperStrategyOpportunity['eligibilityState'] = 'ready';
    let eligibilityReasonAr = 'اجتازت كافة ركائز التحليل · جاهزة للتنفيذ الفوري (Spot Only)';
    let eligibilityReasonEn = 'All Spot strategy pillars verified · Ready for execution';

    if (openSymbols.has(r.symbol)) {
      eligibilityState = 'open';
      eligibilityReasonAr = 'صفقة مفتوحة حالياً في المحفظة';
      eligibilityReasonEn = 'Position currently open';
    } else if ((cooldownMap.get(r.symbol) || 0) >= nowMs - cooldownMs) {
      eligibilityState = 'cooldown';
      eligibilityReasonAr = 'فترة تهدئة مؤقتة بعد صفقة سابقة';
      eligibilityReasonEn = 'Temporary post-trade cooldown';
    } else if (!Number.isFinite(r.quoteVolume) || r.quoteVolume < 1_000_000) {
      eligibilityState = 'filtered';
      eligibilityReasonAr = 'السيولة أقل من الحد الأدنى (1M USDT)';
      eligibilityReasonEn = '24h liquidity below $1M minimum';
    } else if (r.riskLevel === 'high') {
      eligibilityState = 'filtered';
      eligibilityReasonAr = 'مستوى المخاطرة مرتفع حالياً';
      eligibilityReasonEn = 'Elevated market risk';
    } else if (r.ignition?.stage === 'late_chasing') {
      eligibilityState = 'filtered';
      eligibilityReasonAr = 'حركة متأخرة (تجنّب المطاردة السعرية)';
      eligibilityReasonEn = 'Late chasing guard active';
    } else if (r.earlyDetection?.classification === 'Failed Breakout') {
      eligibilityState = 'filtered';
      eligibilityReasonAr = 'إشارة اختراق فاشل';
      eligibilityReasonEn = 'Failed breakout detected';
    } else if (
      mode === 'smart_confluence' &&
      (!r.mtf?.aligned || r.preExplosion?.mtfMatrix?.hasConflict)
    ) {
      eligibilityState = 'filtered';
      eligibilityReasonAr = 'تعارض في توافق الأطر الزمنية (MTF)';
      eligibilityReasonEn = 'Multi-timeframe alignment conflict';
    } else if (mode === 'smart_confluence' && alignedCount < 2) {
      eligibilityState = 'filtered';
      eligibilityReasonAr = 'توافق الاستراتيجيات أقل من الحد الأدنى';
      eligibilityReasonEn = 'Insufficient multi-strategy alignment';
    } else if (compositeScore < minScore && pick.score < minScore) {
      eligibilityState = 'filtered';
      eligibilityReasonAr = `التقييم (${compositeScore}) أقل من حد الدخول (${minScore})`;
      eligibilityReasonEn = `Score (${compositeScore}) below entry threshold (${minScore})`;
    } else if (
      mode === 'smart_confluence' &&
      r.ignition?.spreadPct !== null &&
      r.ignition?.spreadPct !== undefined &&
      r.ignition.spreadPct > 0.25
    ) {
      eligibilityState = 'filtered';
      eligibilityReasonAr = 'السبريد مرتفع عن الحد الآمن';
      eligibilityReasonEn = 'Spread above safety cap';
    }

    list.push({
      symbol: r.symbol,
      baseAsset: r.baseAsset,
      timeframe: pick.timeframe,
      strategyKey: pick.strategyKey,
      strategyLabelAr: pick.labelAr,
      strategyLabelEn: pick.labelEn,
      score: Math.round(pick.score),
      compositeScore,
      reliabilityScore: reliability,
      alignedStrategiesCount: alignedCount,
      totalStrategies,
      price: r.price,
      priceChangePercent: r.priceChangePercent,
      quoteVolume: r.quoteVolume,
      volumeSurgeRatio: Number((r.primaryIndicators?.volumeRatio20 ?? 1).toFixed(2)),
      takerBuyPct: Number((r.ignition?.takerBuyPct ?? 50).toFixed(1)),
      rsi: Number((r.primaryIndicators?.rsi ?? 50).toFixed(1)),
      entryPrice,
      stopLoss,
      tp1,
      tp2,
      tp3,
      expectedTp1Pct,
      expectedTp3Pct,
      riskPct,
      riskRewardRatio,
      reasonAr: pick.reasonAr,
      reasonEn: pick.reasonEn,
      spotOnly: true,
      pillars,
      eligibleForAuto: eligibilityState === 'ready',
      eligibilityReasonAr,
      eligibilityReasonEn,
      eligibilityState,
    });
  }

  return list
    .sort((a, b) => {
      if (a.eligibleForAuto !== b.eligibleForAuto) return a.eligibleForAuto ? -1 : 1;
      const aPillars = a.pillars?.filter((p) => p.passed).length ?? 0;
      const bPillars = b.pillars?.filter((p) => p.passed).length ?? 0;
      return (
        b.compositeScore - a.compositeScore ||
        bPillars - aPillars ||
        b.reliabilityScore - a.reliabilityScore ||
        b.alignedStrategiesCount - a.alignedStrategiesCount
      );
    })
    .slice(0, limit);
}

/**
 * Selects strictly the single strongest Spot-Only trade candidate synthesized across all analyses.
 */
export function selectSingleStrongestSpotOpportunity(
  results: UnifiedScanResult[],
  options: ExtractOpportunitiesOptions = {}
): PaperStrategyOpportunity | null {
  return extractTopStrategyOpportunities(results, { ...options, limit: 1 })[0] ?? null;
}

