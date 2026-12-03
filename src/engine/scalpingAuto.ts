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
  > &
    Partial<Pick<UnifiedScanResult, 'price' | 'priceChangePercent' | 'primaryIndicators'>>
): PaperScalpingSetup | null {
  if ((result.reliabilityScore ?? 0) < 75) return null;
  if (result.riskLevel === 'high') return null;
  if (!evaluateMtf5m15m1hAlignment(result).ok) return null;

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

  if (!evaluateAntiChopGuard(result as UnifiedScanResult).ok) return null;
  if (!evaluateEntryTimingPullback(result as UnifiedScanResult).ok) return null;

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
    if (impulse.rsi < 48 || impulse.rsi >= 73 || impulse.macdHistogram <= 0) continue;
    if (!impulse.brokeMicroResistance && !impulse.brokeUpperBand) continue;
    const combinedScore = Math.round(scalp.score * 0.6 + impulse.score * 0.4);
    setups.push({ timeframe, score: scalp.score, explosionScore: impulse.score, combinedScore });
  }
  return setups.sort((a, b) => b.combinedScore - a.combinedScore || b.score - a.score)[0] ?? null;
}

export interface ExtractOpportunitiesOptions {
  mode?: PaperAutoStrategyMode;
  minScore?: number;
  feePct?: number;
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

/**
 * Rule 2: Confirm 5m & 15m alignment while respecting the 1h primary trend.
 */
export function evaluateMtf5m15m1hAlignment(
  result: Pick<UnifiedScanResult, 'mtf' | 'preExplosion'>
): { ok: boolean; detail: string } {
  if (!result.mtf?.aligned) {
    return { ok: false, detail: 'MTF Unaligned' };
  }
  if (result.preExplosion?.mtfMatrix?.hasConflict) {
    return { ok: false, detail: 'MTF Conflict' };
  }
  if (result.preExplosion?.mtfMatrix?.macroBias === 'bearish') {
    return { ok: false, detail: '1h/4h Bearish' };
  }

  const rows = result.mtf?.rows;
  if (Array.isArray(rows) && rows.length > 0) {
    const r5 = rows.find((x) => x.timeframe === '5m');
    const r15 = rows.find((x) => x.timeframe === '15m');
    const r1h = rows.find((x) => x.timeframe === '1h');

    if (r5?.trend === 'bearish' || r15?.trend === 'bearish') {
      return { ok: false, detail: '5m/15m Bearish' };
    }
    if (r1h?.trend === 'bearish') {
      return { ok: false, detail: '1h Trend Bearish' };
    }
    if (r5 && r15 && r5.trend !== 'bullish' && r15.trend !== 'bullish') {
      return { ok: false, detail: '5m+15m Weak' };
    }
    if (r5 && r15 && r1h) {
      const bullishCount = [r5, r15, r1h].filter((x) => x.trend === 'bullish').length;
      if (bullishCount < 2) {
        return { ok: false, detail: '5m·15m·1h Neutral' };
      }
      return { ok: true, detail: `5m·15m·1h (${bullishCount}/3)` };
    }
  }

  return {
    ok: true,
    detail: `${result.preExplosion?.mtfMatrix?.alignmentScore ?? 80}%`,
  };
}

/**
 * Rule 1: Require at least 2 distinct strategies agreeing (reduce random single-signal entries).
 */
export function countDistinctAlignedStrategies(result: UnifiedScanResult): number {
  let count = 0;
  if ((result.scalpingExplosion?.score ?? 0) >= 62 || (result.scalping?.score ?? 0) >= 68) count++;
  if ((result.preExplosion?.preExplosionScore ?? 0) >= 62 || (result.preBreakout?.score ?? 0) >= 62) count++;
  if ((result.breakout?.score ?? 0) >= 62 && result.breakout?.phase !== 'false_breakout_risk') count++;
  if ((result.momentum?.score ?? 0) >= 62) count++;
  if ((result.earlyDetection?.score ?? 0) >= 65 && result.earlyDetection?.classification !== 'Failed Breakout') count++;
  if ((result.explosion?.score ?? 0) >= 62) count++;
  return Math.max(count, result.ignition?.alignedStrategiesCount ?? 0);
}

/**
 * Rule 3: Avoid choppy, weak, or conflicted market structure.
 */
export function evaluateAntiChopGuard(result: UnifiedScanResult): { ok: boolean; reasonAr?: string; reasonEn?: string } {
  if (result.preExplosion?.mtfMatrix?.hasConflict) {
    return {
      ok: false,
      reasonAr: 'سوق متضارب بين الأطر الزمنية',
      reasonEn: 'Conflicted multi-timeframe structure',
    };
  }
  if (result.preExplosion?.squeeze?.illiquidDeadMarket) {
    return {
      ok: false,
      reasonAr: 'سوق راكد قليل السيولة (تذبذب ميت)',
      reasonEn: 'Dead illiquid sideways market',
    };
  }
  const volRatio = result.primaryIndicators?.volumeRatio20;
  if (volRatio !== undefined && Number.isFinite(volRatio) && volRatio < 1.05) {
    return {
      ok: false,
      reasonAr: 'حجم التداول ضعيف (سوق عرضي متذبذب)',
      reasonEn: 'Weak volume expansion (choppy range)',
    };
  }
  const atrPct = result.primaryIndicators?.atrPct;
  if (
    atrPct !== undefined &&
    Number.isFinite(atrPct) &&
    atrPct > 0 &&
    atrPct < 0.18 &&
    (volRatio ?? 1) < 1.35
  ) {
    return {
      ok: false,
      reasonAr: `تذبذب ضعيف جداً (ATR ${atrPct.toFixed(2)}% لا يغطي الرسوم)`,
      reasonEn: `Dead volatility chop (ATR ${atrPct.toFixed(2)}%)`,
    };
  }
  const emaSlope = result.primaryIndicators?.ema21SlopePct;
  if (
    emaSlope !== undefined &&
    Number.isFinite(emaSlope) &&
    emaSlope < -0.05 &&
    (volRatio ?? 1) < 1.35
  ) {
    return {
      ok: false,
      reasonAr: 'ميل الاتجاه المتوسط سلبي ومتذبذب (تجنّب الدخول)',
      reasonEn: 'Negative / choppy EMA21 slope without volume expansion',
    };
  }
  const wickRatio = result.primaryIndicators?.upperWickRatio;
  if (wickRatio !== undefined && Number.isFinite(wickRatio) && wickRatio > 0.62) {
    return {
      ok: false,
      reasonAr: 'ذيول علوية عالية تشير لتذبذب ورفض سعري',
      reasonEn: 'Excessive upper-wick rejection (choppy price action)',
    };
  }
  if (
    result.ignition?.tradesSurgeRatio !== undefined &&
    Number.isFinite(result.ignition.tradesSurgeRatio) &&
    result.ignition.tradesSurgeRatio < 1.0
  ) {
    return {
      ok: false,
      reasonAr: 'معدل الصفقات النشطة ضعيف حالياً',
      reasonEn: 'Weak live trade activity ratio',
    };
  }
  return { ok: true };
}

/**
 * Rule 4: Prevent chasing extended pumps; prefer pullback / healthy base entries.
 */
export function evaluateEntryTimingPullback(result: UnifiedScanResult): {
  ok: boolean;
  isHealthyPullback: boolean;
  reasonAr?: string;
  reasonEn?: string;
} {
  if (
    result.ignition?.stage === 'late_chasing' ||
    result.scalpingExplosion?.phase === 'overextended_exhaustion' ||
    result.preExplosion?.lifecycle?.stage === 'Exhaustion'
  ) {
    return {
      ok: false,
      isHealthyPullback: false,
      reasonAr: 'العملة في موجة صعود متأخرة (تجنّب المطاردة)',
      reasonEn: 'Late overextended surge (avoid chasing)',
    };
  }
  if ((result.priceChangePercent ?? 0) >= 18) {
    return {
      ok: false,
      isHealthyPullback: false,
      reasonAr: `العملة ارتفعت +${result.priceChangePercent.toFixed(1)}% خلال 24س — انتظر تصحيحاً`,
      reasonEn: `Already pumped +${result.priceChangePercent.toFixed(1)}% (wait for pullback)`,
    };
  }
  const rsi = result.primaryIndicators?.rsi;
  if (rsi !== undefined && Number.isFinite(rsi) && rsi >= 73) {
    return {
      ok: false,
      isHealthyPullback: false,
      reasonAr: `تشبع شرائي (RSI ${rsi.toFixed(0)}) — انتظر ارتداد تصحيحي`,
      reasonEn: `Overbought RSI ${rsi.toFixed(0)} (wait for pullback)`,
    };
  }
  const ema21 = result.primaryIndicators?.ema21;
  const distEma21Pct =
    ema21 && ema21 > 0 && result.price > 0
      ? ((result.price - ema21) / ema21) * 100
      : 0;
  if (distEma21Pct > 4.5) {
    return {
      ok: false,
      isHealthyPullback: false,
      reasonAr: `السعر ابتعد +${distEma21Pct.toFixed(1)}% عن EMA21 — انتظر تصحيح الدخول`,
      reasonEn: `Extended +${distEma21Pct.toFixed(1)}% above EMA21 (wait for pullback)`,
    };
  }

  const isHealthyPullback =
    (rsi === undefined || (rsi >= 45 && rsi <= 64)) &&
    distEma21Pct >= -1.0 &&
    distEma21Pct <= 2.4 &&
    (result.priceChangePercent ?? 0) < 10;

  return { ok: true, isHealthyPullback };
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
  mtfCheck: { ok: boolean; detail: string },
  chopCheck: { ok: boolean },
  timingCheck: { ok: boolean; isHealthyPullback: boolean },
  distinctStrategies: number,
  netExpectedTp1Pct: number,
  netRiskReward: number
): PaperStrategyPillar[] {
  const spread = r.ignition?.spreadPct;
  const liquidityAndChopOk =
    Number.isFinite(r.quoteVolume) &&
    r.quoteVolume >= 1_000_000 &&
    (spread === null || spread === undefined || spread <= 0.2) &&
    chopCheck.ok;

  const takerPct = Number((r.ignition?.takerBuyPct ?? 50).toFixed(1));
  const obPct = r.ignition?.orderbookBuyPct;
  const orderFlowOk =
    takerPct >= 51 &&
    (obPct === null || obPct === undefined || obPct >= 48);

  const totalStrats = r.ignition?.totalStrategies ?? 7;
  const confluenceOk = distinctStrategies >= 2;

  const reliability = Math.round(r.reliabilityScore ?? r.totalScore ?? 0);
  const timingSafetyOk =
    reliability >= 70 &&
    r.riskLevel !== 'high' &&
    timingCheck.ok &&
    r.earlyDetection?.classification !== 'Failed Breakout';

  const netRrOk = netExpectedTp1Pct >= 0.8 && netRiskReward >= 1.05;

  return [
    {
      key: 'mtf',
      labelAr: 'توافق 5m·15m·1h',
      labelEn: '5m·15m·1h Sync',
      passed: mtfCheck.ok,
      detail: mtfCheck.detail,
    },
    {
      key: 'liquidity',
      labelAr: 'سيولة وتجنّب التذبذب',
      labelEn: 'Liquidity & Trend',
      passed: liquidityAndChopOk,
      detail: `Vol ${(r.primaryIndicators?.volumeRatio20 ?? 1).toFixed(1)}x`,
    },
    {
      key: 'orderflow',
      labelAr: 'تدفق الشراء الحقيقي',
      labelEn: 'Buyer Flow',
      passed: orderFlowOk,
      detail: `Buy ${takerPct}%`,
    },
    {
      key: 'confluence',
      labelAr: 'اتفاق استراتيجيتين+',
      labelEn: '≥2 Strategies Sync',
      passed: confluenceOk,
      detail: `${distinctStrategies}/${totalStrats}`,
    },
    {
      key: 'timing',
      labelAr: 'دخول تصحيحي آمن',
      labelEn: 'Pullback / No-Chase',
      passed: timingSafetyOk,
      detail: timingCheck.isHealthyPullback ? 'Pullback OK' : `RSI ${Math.round(r.primaryIndicators?.rsi ?? 55)}`,
    },
    {
      key: 'net_rr',
      labelAr: 'العائد الصافي بعد الرسوم',
      labelEn: 'Net Profit After Fees',
      passed: netRrOk,
      detail: `+${netExpectedTp1Pct.toFixed(1)}% · 1:${netRiskReward.toFixed(1)}`,
    },
  ];
}

/**
 * Extracts and ranks the strongest Spot trading opportunities across all scanner analyses,
 * enforcing multi-strategy confluence (>=2), 5m/15m/1h trend alignment, anti-chop,
 * pullback/anti-chasing timing, and net-after-fees viability.
 */
export function extractTopStrategyOpportunities(
  results: UnifiedScanResult[],
  options: ExtractOpportunitiesOptions = {}
): PaperStrategyOpportunity[] {
  const mode: PaperAutoStrategyMode = options.mode ?? 'smart_confluence';
  const minScore = options.minScore ?? 72;
  const feePct = Number.isFinite(options.feePct) ? Math.max(0, Number(options.feePct)) : 0.1;
  const estimatedRoundTripCostPct = Number((feePct * 2 + 0.1).toFixed(2));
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
    const distinctStrategies = countDistinctAlignedStrategies(r);
    const totalStrategies = r.ignition?.totalStrategies ?? 7;

    const expectedTp1Pct = Number((((tp1 - entryPrice) / entryPrice) * 100).toFixed(2));
    const expectedTp3Pct = Number((((tp3 - entryPrice) / entryPrice) * 100).toFixed(2));
    const netExpectedTp1Pct = Number((expectedTp1Pct - estimatedRoundTripCostPct).toFixed(2));
    const riskPct = Number((((entryPrice - stopLoss) / entryPrice) * 100).toFixed(2));
    const netRiskReward =
      riskPct + estimatedRoundTripCostPct > 0
        ? Number((netExpectedTp1Pct / (riskPct + estimatedRoundTripCostPct)).toFixed(2))
        : 0;
    const riskRewardRatio =
      refs?.riskRewardRatio && Number.isFinite(refs.riskRewardRatio)
        ? Number(refs.riskRewardRatio.toFixed(2))
        : riskPct > 0
          ? Number((expectedTp1Pct / riskPct).toFixed(2))
          : 1.5;

    const mtfCheck = evaluateMtf5m15m1hAlignment(r);
    const chopCheck = evaluateAntiChopGuard(r);
    const timingCheck = evaluateEntryTimingPullback(r);

    const pillars = buildSpotPillars(
      r,
      mtfCheck,
      chopCheck,
      timingCheck,
      distinctStrategies,
      netExpectedTp1Pct,
      netRiskReward
    );
    const passedPillarsCount = pillars.filter((p) => p.passed).length;

    const compositeScore = Math.min(
      100,
      Math.round(
        pick.score * 0.42 +
          (r.totalScore ?? pick.score) * 0.25 +
          reliability * 0.21 +
          (distinctStrategies >= 3 ? 4 : distinctStrategies >= 2 ? 2 : 0) +
          (timingCheck.isHealthyPullback ? 3 : 0) +
          (passedPillarsCount === pillars.length ? 5 : 0)
      )
    );

    let eligibilityState: PaperStrategyOpportunity['eligibilityState'] = 'ready';
    let eligibilityReasonAr = `توافق ${distinctStrategies} استراتيجيات + 5m/15m/1h + صافي +${netExpectedTp1Pct.toFixed(2)}% بعد الرسوم`;
    let eligibilityReasonEn = `${distinctStrategies} strategies + 5m/15m/1h aligned · +${netExpectedTp1Pct.toFixed(2)}% net after fees`;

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
    } else if (!timingCheck.ok) {
      eligibilityState = 'filtered';
      eligibilityReasonAr = timingCheck.reasonAr || 'حركة متأخرة (تجنّب المطاردة السعرية)';
      eligibilityReasonEn = timingCheck.reasonEn || 'Late chasing guard active';
    } else if (r.earlyDetection?.classification === 'Failed Breakout') {
      eligibilityState = 'filtered';
      eligibilityReasonAr = 'إشارة اختراق فاشل';
      eligibilityReasonEn = 'Failed breakout detected';
    } else if (distinctStrategies < 2) {
      eligibilityState = 'filtered';
      eligibilityReasonAr = 'مطلوب اتفاق استراتيجيتين مختلفتين على الأقل لتقليل الدخول العشوائي';
      eligibilityReasonEn = 'Requires at least 2 distinct strategies aligned';
    } else if (!mtfCheck.ok) {
      eligibilityState = 'filtered';
      eligibilityReasonAr = `تعارض في توافق 5m و15m مع اتجاه 1h (${mtfCheck.detail})`;
      eligibilityReasonEn = `5m/15m/1h trend alignment not confirmed (${mtfCheck.detail})`;
    } else if (!chopCheck.ok) {
      eligibilityState = 'filtered';
      eligibilityReasonAr = chopCheck.reasonAr || 'سوق متذبذب أو حركة ضعيفة';
      eligibilityReasonEn = chopCheck.reasonEn || 'Choppy or weak market conditions';
    } else if (netExpectedTp1Pct < 0.8 || netRiskReward < 1.05) {
      eligibilityState = 'filtered';
      eligibilityReasonAr = `العائد الصافي بعد الرسوم (+${netExpectedTp1Pct.toFixed(2)}%) لا يغطي المخاطرة والرسوم`;
      eligibilityReasonEn = `Net TP1 after fees (+${netExpectedTp1Pct.toFixed(2)}%) insufficient`;
    } else if (compositeScore < minScore && pick.score < minScore) {
      eligibilityState = 'filtered';
      eligibilityReasonAr = `التقييم (${compositeScore}) أقل من حد الدخول (${minScore})`;
      eligibilityReasonEn = `Score (${compositeScore}) below entry threshold (${minScore})`;
    } else if (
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
      alignedStrategiesCount: distinctStrategies,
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
      netExpectedTp1Pct,
      estimatedRoundTripCostPct,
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

