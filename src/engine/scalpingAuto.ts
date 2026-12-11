import type {
  AutoInspectedCoin,
  AutoInspectionVerdict,
  BtcRegimeSnapshot,
  MonitoredAutoCoin,
  PaperAutoStrategyMode,
  PaperExecutionMode,
  PaperPortfolioConfig,
  PaperPortfolioState,
  PaperScalpingTimeframe,
  PaperStrategyOpportunity,
  PaperStrategyPillar,
  PaperTradePosition,
  QueuedAutoOpportunity,
  ScalpingExplosionResult,
  StrategyEvaluation,
  SuggestedScalpCoin,
  Timeframe,
  UnifiedScanResult,
} from './types.ts';

export interface VerifiedExternalSignalRef {
  symbol: string;
  origin: 'telegram_verified' | 'intelligence_center';
  strategyKey?: string;
  strategyLabelAr?: string;
  strategyLabelEn?: string;
  score: number;
  timeframe?: Timeframe;
  entryPrice?: number;
  createdAt?: number;
}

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
  lossCooldownLastAtBySymbol?: Map<string, number>;
  lossCooldownMs?: number;
  btcRegime?: BtcRegimeSnapshot | null;
  respectBtcGuard?: boolean;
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

/**
 * Rule 5: Reject bearish exhaustion / smart-money distribution / false breakout traps
 * when deep preExplosion telemetry is available.
 */
export function evaluateOrderFlowTrapGuard(result: UnifiedScanResult): {
  ok: boolean;
  reasonAr?: string;
  reasonEn?: string;
} {
  const pe = result.preExplosion;
  if (!pe) return { ok: true };

  if (pe.accumulation?.regime === 'distribution') {
    return {
      ok: false,
      reasonAr: 'مرحلة تصريف سيولة (Distribution) — تجنّب الشراء',
      reasonEn: 'Smart-money distribution detected',
    };
  }
  if (
    pe.liquiditySweep?.falseBreakoutTrap ||
    pe.liquiditySweep?.sweepType === 'bearish_high_sweep_trap'
  ) {
    return {
      ok: false,
      reasonAr: 'كسر كاذب ومصيدة سيولة علوية',
      reasonEn: 'False breakout / upper liquidity sweep trap',
    };
  }
  if (pe.divergence?.volumeDivergence === 'bearish_exhaustion') {
    return {
      ok: false,
      reasonAr: 'تشبع شرائي وضعف تداول سلبي (Bearish Exhaustion)',
      reasonEn: 'Bearish volume exhaustion divergence',
    };
  }
  if (
    (pe.divergence?.bearishCount ?? 0) > (pe.divergence?.bullishCount ?? 0) &&
    (pe.divergence?.rsiDivergence === 'regular_bearish' ||
      pe.divergence?.macdDivergence === 'regular_bearish')
  ) {
    return {
      ok: false,
      reasonAr: 'دايفرجنس هبوطي على مؤشرات الزخم',
      reasonEn: 'Bearish momentum divergence active',
    };
  }
  if (pe.orderFlow?.priceCvdDivergence === 'bearish_exhaustion') {
    return {
      ok: false,
      reasonAr: 'تباعد سلبي بين السعر وـ CVD (تصريف مستتر)',
      reasonEn: 'Price-CVD bearish exhaustion detected',
    };
  }
  if (
    pe.orderFlow &&
    ((Number.isFinite(pe.orderFlow.takerBuySellRatio) && pe.orderFlow.takerBuySellRatio < 0.72) ||
      (pe.orderFlow.orderBookImbalancePct !== null &&
        Number.isFinite(pe.orderFlow.orderBookImbalancePct) &&
        pe.orderFlow.orderBookImbalancePct < -25))
  ) {
    return {
      ok: false,
      reasonAr: 'هيمنة عروض البيع في دفتر الأوامر',
      reasonEn: 'Heavy ask pressure in order book',
    };
  }

  return { ok: true };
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
  const baseMinScore = options.minScore ?? 72;
  const feePct = Number.isFinite(options.feePct) ? Math.max(0, Number(options.feePct)) : 0.1;
  const estimatedRoundTripCostPct = Number((feePct * 2 + 0.1).toFixed(2));
  const openSymbols = options.openSymbols ?? new Set<string>();
  const cooldownMap = options.cooldownLastAtBySymbol ?? new Map<string, number>();
  const cooldownMs = options.cooldownMs ?? 300_000;
  const lossCooldownMap = options.lossCooldownLastAtBySymbol ?? new Map<string, number>();
  const lossCooldownMs = options.lossCooldownMs ?? 900_000;
  const btcRegime = options.btcRegime ?? null;
  const respectBtcGuard = options.respectBtcGuard ?? true;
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
    const trapCheck = evaluateOrderFlowTrapGuard(r);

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

    const sweepBonus =
      r.preExplosion?.liquiditySweep?.sweepType === 'bullish_low_sweep_reclaim' ? 3 : 0;
    const squeezeBonus =
      r.preExplosion?.squeeze?.isSqueezeOn && (r.preExplosion.squeeze.squeezeScore ?? 0) >= 60 ? 2 : 0;
    const flowBonus =
      (r.preExplosion?.orderFlow?.takerBuySellRatio ?? 1) >= 1.25 ||
      (r.preExplosion?.orderFlow?.orderBookImbalancePct ?? 0) >= 18
        ? 2
        : 0;

    const compositeScore = Math.min(
      100,
      Math.round(
        pick.score * 0.41 +
          (r.totalScore ?? pick.score) * 0.24 +
          reliability * 0.21 +
          (distinctStrategies >= 3 ? 4 : distinctStrategies >= 2 ? 2 : 0) +
          (timingCheck.isHealthyPullback ? 3 : 0) +
          (passedPillarsCount === pillars.length ? 5 : 0) +
          sweepBonus +
          squeezeBonus +
          flowBonus
      )
    );

    const isAltcoin = r.symbol !== 'BTCUSDT';
    const btcCautionRaise =
      respectBtcGuard && btcRegime?.regime === 'caution' && isAltcoin ? 5 : 0;
    const effectiveMinScore = Math.min(95, baseMinScore + btcCautionRaise);

    let eligibilityState: PaperStrategyOpportunity['eligibilityState'] = 'ready';
    let filterCategory: PaperStrategyOpportunity['filterCategory'] | undefined;
    let eligibilityReasonAr = `توافق ${distinctStrategies} استراتيجيات + 5m/15m/1h + صافي +${netExpectedTp1Pct.toFixed(2)}% بعد الرسوم`;
    let eligibilityReasonEn = `${distinctStrategies} strategies + 5m/15m/1h aligned · +${netExpectedTp1Pct.toFixed(2)}% net after fees`;

    if (openSymbols.has(r.symbol)) {
      eligibilityState = 'open';
      filterCategory = 'open';
      eligibilityReasonAr = 'صفقة مفتوحة حالياً في المحفظة';
      eligibilityReasonEn = 'Position currently open';
    } else if ((lossCooldownMap.get(r.symbol) || 0) >= nowMs - lossCooldownMs) {
      eligibilityState = 'cooldown';
      filterCategory = 'cooldown';
      eligibilityReasonAr = 'تهدئة ممتدة بعد وقف خسارة لتجنّب تكرار الخسارة';
      eligibilityReasonEn = 'Extended post-SL cooldown active';
    } else if ((cooldownMap.get(r.symbol) || 0) >= nowMs - cooldownMs) {
      eligibilityState = 'cooldown';
      filterCategory = 'cooldown';
      eligibilityReasonAr = 'فترة تهدئة مؤقتة بعد صفقة سابقة';
      eligibilityReasonEn = 'Temporary post-trade cooldown';
    } else if (
      respectBtcGuard &&
      btcRegime &&
      (btcRegime.blockNewAltcoinAlerts || btcRegime.regime === 'risk_off') &&
      isAltcoin
    ) {
      eligibilityState = 'filtered';
      filterCategory = 'btc_guard';
      eligibilityReasonAr = 'درع البيتكوين (Risk-Off): تم إيقاف دخول العملات البديلة لحماية رأس المال';
      eligibilityReasonEn = 'BTC Risk-Off Guard: Altcoin entries paused';
    } else if (!Number.isFinite(r.quoteVolume) || r.quoteVolume < 1_000_000) {
      eligibilityState = 'filtered';
      filterCategory = 'liquidity';
      eligibilityReasonAr = 'السيولة أقل من الحد الأدنى (1M USDT)';
      eligibilityReasonEn = '24h liquidity below $1M minimum';
    } else if (r.riskLevel === 'high') {
      eligibilityState = 'filtered';
      filterCategory = 'risk';
      eligibilityReasonAr = 'مستوى المخاطرة مرتفع حالياً';
      eligibilityReasonEn = 'Elevated market risk';
    } else if (!trapCheck.ok) {
      eligibilityState = 'filtered';
      filterCategory = 'divergence_trap';
      eligibilityReasonAr = trapCheck.reasonAr || 'إشارة تصريف أو دايفرجنس سلبي';
      eligibilityReasonEn = trapCheck.reasonEn || 'Distribution or bearish trap detected';
    } else if (!timingCheck.ok) {
      eligibilityState = 'filtered';
      filterCategory = 'chasing';
      eligibilityReasonAr = timingCheck.reasonAr || 'حركة متأخرة (تجنّب المطاردة السعرية)';
      eligibilityReasonEn = timingCheck.reasonEn || 'Late chasing guard active';
    } else if (r.earlyDetection?.classification === 'Failed Breakout') {
      eligibilityState = 'filtered';
      filterCategory = 'chasing';
      eligibilityReasonAr = 'إشارة اختراق فاشل';
      eligibilityReasonEn = 'Failed breakout detected';
    } else if (distinctStrategies < 2) {
      eligibilityState = 'filtered';
      filterCategory = 'confluence';
      eligibilityReasonAr = 'مطلوب اتفاق استراتيجيتين مختلفتين على الأقل لتقليل الدخول العشوائي';
      eligibilityReasonEn = 'Requires at least 2 distinct strategies aligned';
    } else if (!mtfCheck.ok) {
      eligibilityState = 'filtered';
      filterCategory = 'mtf';
      eligibilityReasonAr = `تعارض في توافق 5m و15m مع اتجاه 1h (${mtfCheck.detail})`;
      eligibilityReasonEn = `5m/15m/1h trend alignment not confirmed (${mtfCheck.detail})`;
    } else if (!chopCheck.ok) {
      eligibilityState = 'filtered';
      filterCategory = 'chop';
      eligibilityReasonAr = chopCheck.reasonAr || 'سوق متذبذب أو حركة ضعيفة';
      eligibilityReasonEn = chopCheck.reasonEn || 'Choppy or weak market conditions';
    } else if (netExpectedTp1Pct < 0.8 || netRiskReward < 1.05) {
      eligibilityState = 'filtered';
      filterCategory = 'net_rr';
      eligibilityReasonAr = `العائد الصافي بعد الرسوم (+${netExpectedTp1Pct.toFixed(2)}%) لا يغطي المخاطرة والرسوم`;
      eligibilityReasonEn = `Net TP1 after fees (+${netExpectedTp1Pct.toFixed(2)}%) insufficient`;
    } else if (
      r.ignition?.spreadPct !== null &&
      r.ignition?.spreadPct !== undefined &&
      r.ignition.spreadPct > 0.25
    ) {
      eligibilityState = 'filtered';
      filterCategory = 'spread';
      eligibilityReasonAr = 'السبريد مرتفع عن الحد الآمن';
      eligibilityReasonEn = 'Spread above safety cap';
    } else if (compositeScore < effectiveMinScore && (pick.score < effectiveMinScore || btcCautionRaise > 0)) {
      eligibilityState = 'filtered';
      filterCategory = 'score';
      eligibilityReasonAr =
        btcCautionRaise > 0
          ? `تقييم (${compositeScore}) أقل من حد الحذر (${effectiveMinScore} بسبب حالة BTC Caution)`
          : `التقييم (${compositeScore}) أقل من حد الدخول (${effectiveMinScore})`;
      eligibilityReasonEn =
        btcCautionRaise > 0
          ? `Score (${compositeScore}) below BTC Caution threshold (${effectiveMinScore})`
          : `Score (${compositeScore}) below entry threshold (${effectiveMinScore})`;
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
      filterCategory,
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
 * Computes execution Stop Loss & Take-Profit ladder anchored on the actual fill price.
 * When useAdaptiveTargets is enabled (default), blends technical reference levels with bounded safety clamps
 * relative to configured stopLossPct & targetProfitPct so stops respect volatility structure without widening recklessly.
 */
export function computeAdaptiveSpotExitLevels(
  execEntryPrice: number,
  opp: Pick<PaperStrategyOpportunity, 'riskPct' | 'expectedTp1Pct' | 'expectedTp3Pct'> | null,
  config: Pick<
    PaperPortfolioConfig,
    'stopLossPct' | 'targetProfitPct' | 'useAdaptiveTargets' | 'stopLossEnabled' | 'targetMode'
  >,
  options?: {
    feePct?: number;
    askWallPrice?: number | null;
  }
): {
  stopLoss: number;
  tp1: number;
  tp2: number;
  tp3: number;
  adaptiveApplied: boolean;
  wallAdjusted?: boolean;
} {
  const slEnabled = config.stopLossEnabled !== false;
  const baseSlPct = Math.max(0.3, Math.min(15, Number(config.stopLossPct) || 1.5));
  const baseTpPct = Math.max(0.5, Math.min(20, Number(config.targetProfitPct) || 2.0));
  const targetMode = config.targetMode ?? (config.useAdaptiveTargets === false ? 'percentage' : 'technical');
  const useAdaptive = config.useAdaptiveTargets !== false && targetMode !== 'percentage';
  const feePct = options?.feePct !== undefined && Number.isFinite(options.feePct) ? Math.max(0, options.feePct) : 0;
  // When explicit feePct is provided in percentage mode, pad TP1 to cover round-trip entry+exit fees cleanly
  const roundTripFeeBufferPct = feePct > 0 ? Number((feePct * 2).toFixed(3)) : 0;

  if (!useAdaptive || !opp || !Number.isFinite(opp.riskPct) || opp.riskPct <= 0) {
    const grossTpPct =
      targetMode === 'percentage' ? baseTpPct + roundTripFeeBufferPct : baseTpPct;
    const sl = slEnabled ? Number((execEntryPrice * (1 - baseSlPct / 100)).toFixed(8)) : 0;
    const tp1 = Number((execEntryPrice * (1 + grossTpPct / 100)).toFixed(8));
    return {
      stopLoss: sl,
      tp1,
      tp2: Number((tp1 * 1.012).toFixed(8)),
      tp3: Number((tp1 * 1.025).toFixed(8)),
      adaptiveApplied: false,
      wallAdjusted: false,
    };
  }

  // Clamp technical SL to [0.7x .. 1.65x] of configured baseSlPct (capped at 6% max spot risk), or 0 when Spot SL disabled
  const slPct = slEnabled
    ? Math.max(
        Math.max(0.5, baseSlPct * 0.7),
        Math.min(Math.min(6.0, baseSlPct * 1.65), opp.riskPct)
      )
    : 0;
  // Ensure TP1 is at least baseTpPct (plus fees if supplied) and >= 1.25x SL when SL is active
  const minTp1Pct = slEnabled
    ? Math.max(baseTpPct + roundTripFeeBufferPct, Number((slPct * 1.25).toFixed(2)))
    : baseTpPct + roundTripFeeBufferPct;
  const maxTp1Pct = Math.max(minTp1Pct, Math.min(12.0, baseTpPct * 2.4));
  let tp1Pct = Math.max(
    minTp1Pct,
    Math.min(maxTp1Pct, opp.expectedTp1Pct || baseTpPct)
  );
  let wallAdjusted = false;
  const askWall = options?.askWallPrice;
  if (
    targetMode === 'technical' &&
    askWall !== null &&
    askWall !== undefined &&
    Number.isFinite(askWall) &&
    askWall > execEntryPrice
  ) {
    const frontRunPrice = askWall * (1 - 0.0015); // Front-run ask wall by -0.15%
    const frontRunPct = ((frontRunPrice - execEntryPrice) / execEntryPrice) * 100;
    const minNetFloorPct = Math.max(baseTpPct * 0.85, roundTripFeeBufferPct + 0.35);
    if (frontRunPct >= minNetFloorPct && frontRunPct < tp1Pct) {
      tp1Pct = Number(frontRunPct.toFixed(3));
      wallAdjusted = true;
    }
  }

  const tp2Pct = Math.max(tp1Pct + 0.8, Math.min(18.0, (opp.expectedTp3Pct || tp1Pct * 1.6) * 0.72));
  const tp3Pct = Math.max(tp2Pct + 0.9, Math.min(24.0, opp.expectedTp3Pct || tp2Pct * 1.3));

  return {
    stopLoss: slEnabled ? Number((execEntryPrice * (1 - slPct / 100)).toFixed(8)) : 0,
    tp1: Number((execEntryPrice * (1 + tp1Pct / 100)).toFixed(8)),
    tp2: Number((execEntryPrice * (1 + tp2Pct / 100)).toFixed(8)),
    tp3: Number((execEntryPrice * (1 + tp3Pct / 100)).toFixed(8)),
    adaptiveApplied: true,
    wallAdjusted,
  };
}

export interface AutoOpportunityFilterSummary {
  ready: number;
  btcBlocked: number;
  chasingOrTrap: number;
  mtfOrChop: number;
  lowScoreOrRr: number;
  cooldownOrOpen: number;
}

export function summarizeOpportunityFilterDiagnostics(
  opportunities: PaperStrategyOpportunity[]
): AutoOpportunityFilterSummary {
  const summary: AutoOpportunityFilterSummary = {
    ready: 0,
    btcBlocked: 0,
    chasingOrTrap: 0,
    mtfOrChop: 0,
    lowScoreOrRr: 0,
    cooldownOrOpen: 0,
  };
  for (const opp of opportunities) {
    if (opp.eligibilityState === 'ready') {
      summary.ready++;
      continue;
    }
    switch (opp.filterCategory) {
      case 'btc_guard':
        summary.btcBlocked++;
        break;
      case 'chasing':
      case 'divergence_trap':
        summary.chasingOrTrap++;
        break;
      case 'mtf':
      case 'chop':
      case 'liquidity':
      case 'spread':
      case 'risk':
        summary.mtfOrChop++;
        break;
      case 'cooldown':
      case 'open':
        summary.cooldownOrOpen++;
        break;
      default:
        summary.lowScoreOrRr++;
        break;
    }
  }
  return summary;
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

export function normalizeUsdtSymbol(raw: string): string {
  const cleaned = (raw || '')
    .trim()
    .toUpperCase()
    .replace(/[\s/_-]+/g, '');
  if (!cleaned) return '';
  const sym = cleaned.endsWith('USDT') ? cleaned : `${cleaned}USDT`;
  return /^[A-Z0-9]{2,20}USDT$/.test(sym) ? sym : '';
}

/**
 * Computes Spot exit levels anchored strictly on the user's chosen scalping profit margin.
 * Both auto-managed paper positions and automated live Binance exits close full qty at TP1.
 */
export function computePinnedScalpExitLevels(
  execEntryPrice: number,
  profitMarginPct: number,
  stopLossPct = 1.5,
  stopLossEnabled = true,
  options?: {
    feePct?: number;
    targetMode?: 'technical' | 'percentage';
    askWallPrice?: number | null;
  }
): { stopLoss: number; tp1: number; tp2: number; tp3: number; wallAdjusted?: boolean } {
  const baseTpPct = Math.max(0.25, Math.min(20, Number(profitMarginPct) || 1.2));
  const safeSlPct = Math.max(0.25, Math.min(15, Number(stopLossPct) || 1.5));
  const feePct = options?.feePct !== undefined && Number.isFinite(options.feePct) ? Math.max(0, options.feePct) : 0;
  // In net fee mode (when feePct is supplied), add buy+sell fee so actual realized net matches margin
  let safeTpPct = feePct > 0 ? Number((baseTpPct + feePct * 2).toFixed(3)) : baseTpPct;
  let wallAdjusted = false;
  if (
    options?.targetMode === 'technical' &&
    options.askWallPrice &&
    Number.isFinite(options.askWallPrice) &&
    options.askWallPrice > execEntryPrice
  ) {
    const frontRunPct = ((options.askWallPrice * 0.9985 - execEntryPrice) / execEntryPrice) * 100;
    const floorPct = Math.max(baseTpPct * 0.85, feePct * 2 + 0.35);
    if (frontRunPct >= floorPct && frontRunPct < safeTpPct * 1.15) {
      safeTpPct = Number(frontRunPct.toFixed(3));
      wallAdjusted = true;
    }
  }
  const tp1 = Number((execEntryPrice * (1 + safeTpPct / 100)).toFixed(8));
  const tp2Pct = Math.max(safeTpPct * 1.4, safeTpPct + 0.5);
  const tp3Pct = Math.max(safeTpPct * 1.9, tp2Pct + 0.6);
  return {
    stopLoss: stopLossEnabled
      ? Number((execEntryPrice * (1 - safeSlPct / 100)).toFixed(8))
      : 0,
    tp1,
    tp2: Number((execEntryPrice * (1 + tp2Pct / 100)).toFixed(8)),
    tp3: Number((execEntryPrice * (1 + tp3Pct / 100)).toFixed(8)),
    wallAdjusted,
  };
}

export interface PinnedScalpEvaluation {
  ok: boolean;
  timeframe: Timeframe;
  score: number;
  reasonAr: string;
  reasonEn: string;
}

/**
 * Evaluates whether a user-pinned USDT Spot pair is in healthy condition for automated scalping re-entry.
 */
export function evaluatePinnedCoinScalpSetup(
  result: UnifiedScanResult | undefined,
  options: {
    symbol: string;
    btcRegime?: BtcRegimeSnapshot | null;
    respectBtcGuard?: boolean;
    liveSpreadPct?: number | null;
  }
): PinnedScalpEvaluation {
  const sym = options.symbol.toUpperCase();
  const isAltcoin = sym !== 'BTCUSDT';
  if (
    options.respectBtcGuard !== false &&
    options.btcRegime &&
    (options.btcRegime.blockNewAltcoinAlerts || options.btcRegime.regime === 'risk_off') &&
    isAltcoin
  ) {
    return {
      ok: false,
      timeframe: '5m',
      score: 0,
      reasonAr: 'درع البيتكوين (Risk-Off): إيقاف مؤقت لسكالبينغ العملات البديلة لحين استقرار BTC',
      reasonEn: 'BTC Risk-Off guard paused altcoin scalp re-entry',
    };
  }

  if (!result) {
    return {
      ok: false,
      timeframe: '5m',
      score: 0,
      reasonAr: `جاري قراءة مؤشرات السكالبينغ الحية لـ ${sym}`,
      reasonEn: `Loading live scalping telemetry for ${sym}`,
    };
  }

  const spread = options.liveSpreadPct ?? result.ignition?.spreadPct;
  if (spread !== null && spread !== undefined && spread > 0.35) {
    return {
      ok: false,
      timeframe: '5m',
      score: 40,
      reasonAr: `السبريد مرتفع حالياً (${spread.toFixed(2)}%) — بانتظار تضييق السيولة`,
      reasonEn: `Spread elevated (${spread.toFixed(2)}%) — waiting for tighter book`,
    };
  }

  const trapCheck = evaluateOrderFlowTrapGuard(result);
  if (!trapCheck.ok) {
    return {
      ok: false,
      timeframe: '5m',
      score: 42,
      reasonAr: trapCheck.reasonAr || 'إشارة تصريف أو مصيدة سيولة — انتظار تصحيح آمن',
      reasonEn: trapCheck.reasonEn || 'Distribution / trap detected — waiting for clean setup',
    };
  }

  const rsi = result.primaryIndicators?.rsi ?? 50;
  if (
    result.ignition?.stage === 'late_chasing' ||
    result.scalpingExplosion?.phase === 'overextended_exhaustion' ||
    rsi >= 75
  ) {
    return {
      ok: false,
      timeframe: result.scalping?.timeframe || '5m',
      score: 45,
      reasonAr: `تشبع شرائي لحظي (RSI ${rsi.toFixed(0)}) — بانتظار تهدئة للعودة للسكالبينغ`,
      reasonEn: `Overheated RSI ${rsi.toFixed(0)} — waiting for scalping pullback`,
    };
  }

  const scalp3 = result.scalpingByTimeframe?.['3m'];
  const scalp5 = result.scalpingByTimeframe?.['5m'];
  const scalp15 = result.scalpingByTimeframe?.['15m'];
  const exp5 = result.scalpingExplosionByTimeframe?.['5m'];
  const exp3 = result.scalpingExplosionByTimeframe?.['3m'];

  const bestTfEntry = [
    { tf: '5m' as Timeframe, score: Math.max(scalp5?.score ?? 0, exp5?.score ?? 0) },
    { tf: '3m' as Timeframe, score: Math.max(scalp3?.score ?? 0, exp3?.score ?? 0) },
    { tf: '15m' as Timeframe, score: scalp15?.score ?? 0 },
  ].sort((a, b) => b.score - a.score)[0];

  const scalpScore = Math.round(
    Math.max(
      bestTfEntry?.score ?? 0,
      result.scalping?.score ?? 0,
      result.scalpingExplosion?.score ?? 0
    )
  );
  const takerBuy = result.ignition?.takerBuyPct ?? 50;
  const volRatio = result.primaryIndicators?.volumeRatio20 ?? 1;
  const obBuy = result.ignition?.orderbookBuyPct;

  if (obBuy !== null && obBuy !== undefined && obBuy < 42 && takerBuy < 49) {
    return {
      ok: false,
      timeframe: bestTfEntry?.tf || '5m',
      score: scalpScore,
      reasonAr: 'ضغط بيع مسيطر في دفتر الأوامر — بانتظار عودة السيولة الشرائية',
      reasonEn: 'Ask dominance in order book — waiting for buyer flow',
    };
  }

  const hasMomentum =
    scalpScore >= 54 ||
    (takerBuy >= 50.5 && volRatio >= 0.9 && rsi >= 35 && rsi <= 71) ||
    (result.mtf?.aligned && rsi >= 38 && rsi <= 68);

  if (!hasMomentum) {
    return {
      ok: false,
      timeframe: bestTfEntry?.tf || '5m',
      score: scalpScore,
      reasonAr: `تقييم السكالبينغ (${scalpScore}) وتدفق الشراء (${takerBuy.toFixed(0)}%) دون إشارة الدخول بعد`,
      reasonEn: `Scalp score ${scalpScore} / buy flow ${takerBuy.toFixed(0)}% waiting for momentum`,
    };
  }

  return {
    ok: true,
    timeframe: bestTfEntry?.tf || '5m',
    score: Math.max(scalpScore, Math.round(result.totalScore ?? 65)),
    reasonAr: `إشارة سكالبينغ نشطة لـ ${sym} (${bestTfEntry?.tf || '5m'} · تقييم ${scalpScore} · شراء ${takerBuy.toFixed(0)}%)`,
    reasonEn: `Active scalp entry on ${sym} (${bestTfEntry?.tf || '5m'} · score ${scalpScore} · buy ${takerBuy.toFixed(0)}%)`,
  };
}

/**
 * Extracts high-liquidity, low-spread, active-volatility Spot coins suited for repeated scalping.
 */
export function extractSuggestedScalpingCoins(
  results: UnifiedScanResult[],
  options: { feePct?: number; limit?: number } = {}
): SuggestedScalpCoin[] {
  const feePct = Number.isFinite(options.feePct) ? Math.max(0, Number(options.feePct)) : 0.1;
  const roundTripFeePct = Number((feePct * 2 + 0.08).toFixed(2));
  const limit = options.limit ?? 8;

  const list: SuggestedScalpCoin[] = [];

  for (const r of results) {
    if (!r || !Number.isFinite(r.price) || r.price <= 0) continue;
    if (!r.symbol?.endsWith('USDT') || isLeveragedTokenSymbol(r.symbol)) continue;
    if (!Number.isFinite(r.quoteVolume) || r.quoteVolume < 2_500_000) continue;

    const spread = r.ignition?.spreadPct ?? null;
    if (spread !== null && spread > 0.22) continue;

    const rsi = r.primaryIndicators?.rsi ?? 50;
    if (rsi >= 74 || rsi <= 24) continue;
    if (r.ignition?.stage === 'late_chasing') continue;
    if (r.preExplosion?.accumulation?.regime === 'distribution') continue;

    const atrPct = Number((r.primaryIndicators?.atrPct ?? 0.5).toFixed(2));
    if (atrPct < 0.22) continue;

    const s3 = r.scalpingByTimeframe?.['3m']?.score ?? 0;
    const s5 = r.scalpingByTimeframe?.['5m']?.score ?? 0;
    const s15 = r.scalpingByTimeframe?.['15m']?.score ?? 0;
    const e5 = r.scalpingExplosion?.score ?? 0;
    const baseScalp = Math.max(s5, s3, s15, r.scalping?.score ?? 0, e5);

    const bestTf: Timeframe =
      s5 >= s3 && s5 >= s15 ? '5m' : s3 >= s15 ? '3m' : '15m';

    const takerBuy = Number((r.ignition?.takerBuyPct ?? 50).toFixed(1));
    const volSurge = Number((r.primaryIndicators?.volumeRatio20 ?? 1).toFixed(2));
    const liquidityScore = Math.min(12, Math.log10(Math.max(1, r.quoteVolume / 1_000_000)) * 5);
    const flowBonus = takerBuy >= 54 ? 6 : takerBuy >= 51 ? 3 : 0;
    const tightSpreadBonus = spread !== null && spread <= 0.06 ? 4 : 0;
    const scalpScore = Math.min(
      100,
      Math.round(baseScalp * 0.68 + (r.reliabilityScore ?? 65) * 0.2 + liquidityScore + flowBonus + tightSpreadBonus)
    );

    const rawSuggestedProfit = Math.max(roundTripFeePct + 0.55, Math.min(2.8, atrPct * 1.15));
    const suggestedProfitPct = Number(rawSuggestedProfit.toFixed(1));

    let readinessAr = 'تذبذب نشط للسكالبينغ';
    let readinessEn = 'Active Scalp Volatility';
    if (e5 >= 70 || r.ignition?.stage === 'ignition_entry') {
      readinessAr = 'انطلاق سكالبينغ فوري';
      readinessEn = 'Ignition Scalp Ready';
    } else if (takerBuy >= 55 && volSurge >= 1.35) {
      readinessAr = 'تدفق شراء وسيولة عالية';
      readinessEn = 'Strong Buyer Flow';
    } else if (rsi >= 45 && rsi <= 62 && r.mtf?.aligned) {
      readinessAr = 'مسار صاعد متزن';
      readinessEn = 'Aligned Scalp Trend';
    }

    const refEntry =
      r.referenceLevels?.entryPrice && r.referenceLevels.entryPrice > 0
        ? r.referenceLevels.entryPrice
        : r.price;

    list.push({
      symbol: r.symbol,
      baseAsset: r.baseAsset,
      timeframe: bestTf,
      price: r.price,
      entryPrice: refEntry,
      priceChangePercent: Number((r.priceChangePercent ?? 0).toFixed(2)),
      quoteVolume: r.quoteVolume,
      scalpScore,
      takerBuyPct: takerBuy,
      volumeSurgeRatio: volSurge,
      rsi: Number(rsi.toFixed(1)),
      atrPct,
      spreadPct: spread !== null ? Number(spread.toFixed(3)) : null,
      suggestedProfitPct,
      readinessAr,
      readinessEn,
    });
  }

  return list
    .sort(
      (a, b) =>
        b.scalpScore - a.scalpScore ||
        b.takerBuyPct - a.takerBuyPct ||
        b.quoteVolume - a.quoteVolume
    )
    .slice(0, limit);
}

/**
 * Selects the #1 leading & strongest suggested scalping coin for automatic rotation
 * after harvesting profit on the previous pinned coin.
 */
export function selectBestSuggestedScalpRotationTarget(
  results: UnifiedScanResult[],
  options: {
    feePct?: number;
    openSymbols?: Set<string>;
    btcRegime?: BtcRegimeSnapshot | null;
    respectBtcGuard?: boolean;
    minScore?: number;
    targetProfitPct?: number;
  } = {}
): SuggestedScalpCoin | null {
  const smartLeader = selectSmartAutoScalpCandidate(results, {
    feePct: options.feePct,
    minScore: options.minScore ?? 68,
    targetProfitPct: options.targetProfitPct,
    openSymbols: options.openSymbols,
    btcRegime: options.btcRegime,
    respectBtcGuard: options.respectBtcGuard,
  });
  if (smartLeader) {
    if (smartLeader.suggestedCoin) {
      return {
        ...smartLeader.suggestedCoin,
        scalpScore: Math.max(smartLeader.suggestedCoin.scalpScore, smartLeader.smartScore),
        entryPrice: smartLeader.entryPrice,
        readinessAr: smartLeader.reasonAr,
        readinessEn: smartLeader.reasonEn,
      };
    }
    const r = smartLeader.scanResult;
    return {
      symbol: smartLeader.symbol,
      baseAsset: smartLeader.baseAsset,
      timeframe: smartLeader.timeframe,
      price: smartLeader.price,
      entryPrice: smartLeader.entryPrice,
      priceChangePercent: Number((r.priceChangePercent ?? 0).toFixed(2)),
      quoteVolume: r.quoteVolume,
      scalpScore: smartLeader.smartScore,
      takerBuyPct: Number((r.ignition?.takerBuyPct ?? 50).toFixed(1)),
      volumeSurgeRatio: Number((r.primaryIndicators?.volumeRatio20 ?? 1).toFixed(2)),
      rsi: Number((r.primaryIndicators?.rsi ?? 50).toFixed(1)),
      atrPct: Number((r.primaryIndicators?.atrPct ?? 0.5).toFixed(2)),
      spreadPct: r.ignition?.spreadPct ?? null,
      suggestedProfitPct: smartLeader.suggestedProfitPct,
      readinessAr: smartLeader.reasonAr,
      readinessEn: smartLeader.reasonEn,
    };
  }

  const suggested = extractSuggestedScalpingCoins(results, {
    feePct: options.feePct,
    limit: 12,
  });
  if (suggested.length === 0) return null;

  const openSymbols = options.openSymbols ?? new Set<string>();
  const respectBtcGuard = options.respectBtcGuard !== false;
  const btcAltBlocked =
    respectBtcGuard &&
    Boolean(
      options.btcRegime &&
        (options.btcRegime.blockNewAltcoinAlerts || options.btcRegime.regime === 'risk_off')
    );

  const nonOpen = suggested.filter(
    (c) => !openSymbols.has(c.symbol) && (!btcAltBlocked || c.symbol === 'BTCUSDT')
  );
  if (nonOpen.length === 0) return null;

  const resultMap = new Map(results.map((r) => [r.symbol, r]));
  for (const candidate of nonOpen) {
    const res = resultMap.get(candidate.symbol);
    const evalRes = evaluatePinnedCoinScalpSetup(res, {
      symbol: candidate.symbol,
      btcRegime: options.btcRegime,
      respectBtcGuard,
    });
    if (evalRes.ok) {
      return candidate;
    }
  }

  return nonOpen[0] ?? null;
}

export interface ScalpEntryPriceTriggerResult {
  ready: boolean;
  targetEntryPrice: number;
  distancePct: number;
  maxAllowedAbovePct: number;
  reasonAr: string;
  reasonEn: string;
}

/**
 * Verifies whether the current live market price has reached the analyzed entry price
 * (preventing high-chase entries while allowing tight execution within the entry zone).
 */
export function evaluateScalpEntryPriceTrigger(params: {
  livePrice: number;
  targetEntryPrice: number;
  atrPct?: number | null;
  allowMomentumPreEntry?: boolean;
  maxMomentumChasePct?: number;
}): ScalpEntryPriceTriggerResult {
  const { livePrice, targetEntryPrice, atrPct, allowMomentumPreEntry, maxMomentumChasePct } = params;
  if (!Number.isFinite(livePrice) || livePrice <= 0 || !Number.isFinite(targetEntryPrice) || targetEntryPrice <= 0) {
    return {
      ready: false,
      targetEntryPrice: 0,
      distancePct: 0,
      maxAllowedAbovePct: 0.25,
      reasonAr: 'سعر الدخول المرجعي غير متاح بعد — جاري إعادة التحليل',
      reasonEn: 'Reference entry price unavailable — re-analyzing',
    };
  }

  const distancePct = Number((((livePrice - targetEntryPrice) / targetEntryPrice) * 100).toFixed(2));
  const safeAtr = atrPct !== null && atrPct !== undefined && Number.isFinite(atrPct) ? atrPct : 0.6;
  const maxAllowedAbovePct = Number(Math.min(0.45, Math.max(0.2, safeAtr * 0.35)).toFixed(2));
  const effectiveMaxAbovePct = allowMomentumPreEntry
    ? Number(Math.min(1.25, Math.max(maxAllowedAbovePct, maxMomentumChasePct ?? 1.25)).toFixed(2))
    : maxAllowedAbovePct;

  if (distancePct > effectiveMaxAbovePct) {
    return {
      ready: false,
      targetEntryPrice,
      distancePct,
      maxAllowedAbovePct,
      reasonAr: `السعر أعلى من نقطة الدخول المحددة بـ +${distancePct.toFixed(2)}% (الهدف ${targetEntryPrice.toFixed(4)}) — بانتظار التراجع لسعر الدخول`,
      reasonEn: `Price is +${distancePct.toFixed(2)}% above calculated entry (${targetEntryPrice.toFixed(4)}) — waiting for entry price`,
    };
  }

  if (distancePct < -2.5) {
    return {
      ready: false,
      targetEntryPrice,
      distancePct,
      maxAllowedAbovePct,
      reasonAr: `السعر كسر أسفل منطقة الدخول بـ ${distancePct.toFixed(2)}% — بانتظار استقرار الدعم`,
      reasonEn: `Price dropped ${distancePct.toFixed(2)}% below entry zone — waiting for support hold`,
    };
  }

  if (allowMomentumPreEntry && distancePct > maxAllowedAbovePct) {
    return {
      ready: true,
      targetEntryPrice,
      distancePct,
      maxAllowedAbovePct,
      reasonAr: `زخم صعود مؤكد — دخول مبكر قبل الهدف (+${distancePct.toFixed(2)}% فوق المرتكز)`,
      reasonEn: `Confirmed upward momentum — early pre-target entry (+${distancePct.toFixed(2)}% above anchor)`,
    };
  }

  return {
    ready: true,
    targetEntryPrice,
    distancePct,
    maxAllowedAbovePct,
    reasonAr: `تم بلوغ منطقة الدخول المناسبة (${distancePct >= 0 ? '+' : ''}${distancePct.toFixed(2)}%)`,
    reasonEn: `Price within validated entry zone (${distancePct >= 0 ? '+' : ''}${distancePct.toFixed(2)}%)`,
  };
}

/**
 * High-liquidity, historically volatile USDT pairs well-suited for active Spot scalping.
 */
export const FAMOUS_VOLATILE_SCALP_SYMBOLS = [
  'SOLUSDT',
  'DOGEUSDT',
  'PEPEUSDT',
  'XRPUSDT',
  'AVAXUSDT',
  'SUIUSDT',
  'NEARUSDT',
  'LINKUSDT',
  'FETUSDT',
  'INJUSDT',
  'WIFUSDT',
  'APTUSDT',
  'RENDERUSDT',
  'ARBUSDT',
  'OPUSDT',
  'ADAUSDT',
  'BNBUSDT',
  'ETHUSDT',
  'SHIBUSDT',
  'BONKUSDT',
  'ORDIUSDT',
  'TIAUSDT',
  'SEIUSDT',
  'TONUSDT',
] as const;

const FAMOUS_VOLATILE_SCALP_SET = new Set<string>(FAMOUS_VOLATILE_SCALP_SYMBOLS);

export function isFamousVolatileScalpPair(symbol: string): boolean {
  return FAMOUS_VOLATILE_SCALP_SET.has((symbol || '').trim().toUpperCase());
}

/**
 * Adapts configured order size smoothly when an account balance is >= $11
 * (e.g. $70 real Spot account while config still defaults to $100), preserving a $0.50 fee cushion.
 */
export function resolveAdaptiveOrderSizeForBalance(params: {
  configuredOrderUsd: number;
  maxSingleOrderUsd?: number;
  availableBalanceUsd?: number | null;
}): {
  effectiveOrderUsd: number;
  clampedToBalance: boolean;
} {
  const maxOrder = Math.max(10, Number(params.maxSingleOrderUsd) || 250);
  const configured = Math.max(10, Math.min(maxOrder, Number(params.configuredOrderUsd) || 100));
  const avail = params.availableBalanceUsd;
  if (
    avail !== null &&
    avail !== undefined &&
    Number.isFinite(avail) &&
    avail >= 11 &&
    configured > avail
  ) {
    const safeAvailOrder = Number(
      Math.max(10, Math.floor((avail - 0.5) * 100) / 100).toFixed(2)
    );
    return {
      effectiveOrderUsd: Math.min(configured, safeAvailOrder),
      clampedToBalance: true,
    };
  }
  return {
    effectiveOrderUsd: configured,
    clampedToBalance: false,
  };
}

export interface AutoBalanceGateInput {
  executionMode: PaperExecutionMode;
  positionSizeUsd?: number;
  maxSingleOrderUsd?: number;
  paperCashBalanceUsd: number;
  binanceConfigured?: boolean;
  binanceCanTrade?: boolean;
  binanceUsdtFreeBalance?: number | null;
}

export interface AutoBalanceGateResult {
  ok: boolean;
  requiredOrderUsd: number;
  availableBalanceUsd: number | null;
  reasonAr: string;
  reasonEn: string;
}

/**
 * Enforces that automated trading & auto-scalping NEVER start or open a trade
 * when available USDT balance (Paper cash OR Live Binance Spot free USDT) is missing or insufficient.
 */
export function validateAutoTradingBalanceGate(
  input: AutoBalanceGateInput
): AutoBalanceGateResult {
  const configuredSize = Number(input.positionSizeUsd);
  const maxOrder = Number(input.maxSingleOrderUsd);
  const safeSize = Number.isFinite(configuredSize) && configuredSize > 0 ? configuredSize : 100;
  const safeMax = Number.isFinite(maxOrder) && maxOrder > 0 ? maxOrder : 250;
  const requiredOrderUsd = Number(Math.max(10, Math.min(safeSize, safeMax)).toFixed(2));

  if (input.executionMode === 'live_binance') {
    const free = input.binanceUsdtFreeBalance ?? null;
    if (!input.binanceConfigured) {
      return {
        ok: false,
        requiredOrderUsd,
        availableBalanceUsd: free,
        reasonAr: 'لا يمكن بدء التداول/السكالبينغ الحقيقي قبل ربط مفاتيح Binance API وتوفر الرصيد.',
        reasonEn: 'Cannot start Live Auto-Scalp before connecting Binance API keys and verifying balance.',
      };
    }
    if (!input.binanceCanTrade) {
      return {
        ok: false,
        requiredOrderUsd,
        availableBalanceUsd: free,
        reasonAr: 'صلاحية التداول الفوري (Spot) غير مفعلة على حساب Binance أو تعذر التحقق منها.',
        reasonEn: 'Binance Spot trading permission is disabled or unverified.',
      };
    }
    if (free === null || !Number.isFinite(free)) {
      return {
        ok: false,
        requiredOrderUsd,
        availableBalanceUsd: null,
        reasonAr: 'بانتظار قراءة وتوفر رصيد USDT الحر من Binance — لن يبدأ التداول بدون رصيد.',
        reasonEn: 'Waiting for readable Binance free USDT balance — auto-trading cannot start without balance.',
      };
    }
    if (free <= 0 || free < requiredOrderUsd) {
      return {
        ok: false,
        requiredOrderUsd,
        availableBalanceUsd: Number(free.toFixed(2)),
        reasonAr: `لا يوجد رصيد USDT كافٍ في Binance للبدء (المتاح: $${free.toFixed(2)} · المطلوب: $${requiredOrderUsd.toFixed(0)}).`,
        reasonEn: `Insufficient Binance USDT balance to start (available: $${free.toFixed(2)}, required: $${requiredOrderUsd.toFixed(0)}).`,
      };
    }
    return {
      ok: true,
      requiredOrderUsd,
      availableBalanceUsd: Number(free.toFixed(2)),
      reasonAr: `رصيد Binance الحر متاح ($${free.toFixed(2)})`,
      reasonEn: `Binance free USDT balance verified ($${free.toFixed(2)})`,
    };
  }

  const paperCash = Number(input.paperCashBalanceUsd);
  const safeCash = Number.isFinite(paperCash) ? Number(paperCash.toFixed(2)) : 0;
  if (safeCash <= 0 || safeCash < requiredOrderUsd) {
    return {
      ok: false,
      requiredOrderUsd,
      availableBalanceUsd: safeCash,
      reasonAr: `لا يمكن بدء السكالبينغ الآلي بدون رصيد كافٍ في المحفظة (المتاح: $${safeCash.toFixed(2)} · المطلوب: $${requiredOrderUsd.toFixed(0)}).`,
      reasonEn: `Cannot start Auto-Scalp without sufficient paper balance (available: $${safeCash.toFixed(2)}, required: $${requiredOrderUsd.toFixed(0)}).`,
    };
  }

  return {
    ok: true,
    requiredOrderUsd,
    availableBalanceUsd: safeCash,
    reasonAr: `رصيد المحفظة متاح ($${safeCash.toFixed(2)})`,
    reasonEn: `Paper cash balance verified ($${safeCash.toFixed(2)})`,
  };
}

export interface TargetProfitFeasibilityResult {
  feasible: boolean;
  targetProfitPct: number;
  projectedMovePct: number;
  headroomRatio: number;
  atrPct: number;
  roundTripCostPct: number;
  reasonAr: string;
  reasonEn: string;
}

/**
 * Evaluates whether a scanned coin has realistic technical volatility and upside room
 * to reach the user's configured target profit % after round-trip trading fees.
 */
export function evaluateTargetProfitFeasibility(
  result: UnifiedScanResult,
  targetProfitPct = 1.2,
  feePct = 0.1
): TargetProfitFeasibilityResult {
  const safeTarget = Math.max(0.25, Math.min(20, Number(targetProfitPct) || 1.2));
  const safeFee = Number.isFinite(feePct) ? Math.max(0, feePct) : 0.1;
  const roundTripCostPct = Number((safeFee * 2 + 0.06).toFixed(2));
  const price = result.price;
  const ind = result.primaryIndicators;
  const refs = result.referenceLevels;

  const rawAtrPct = ind?.atrPct;
  const atrPct =
    rawAtrPct !== undefined && Number.isFinite(rawAtrPct) && rawAtrPct > 0
      ? Number(rawAtrPct.toFixed(2))
      : refs && refs.tp1 > price && price > 0
        ? Number(((((refs.tp1 - price) / price) * 100) / 1.15).toFixed(2))
        : 0.55;

  const refBase =
    refs?.entryPrice && refs.entryPrice > 0 && Math.abs(refs.entryPrice - price) / Math.max(price, 1e-12) < 0.03
      ? refs.entryPrice
      : price;

  const upsideTp1Pct =
    refs && refBase > 0 && refs.tp1 > refBase ? ((refs.tp1 - refBase) / refBase) * 100 : 0;
  const upsideTp2Pct =
    refs && refBase > 0 && refs.tp2 > refBase ? ((refs.tp2 - refBase) / refBase) * 100 : 0;
  const resistanceRoomPct =
    ind && Number.isFinite(ind.resistance) && ind.resistance > price && price > 0
      ? ((ind.resistance - price) / price) * 100
      : 0;
  const bbUpperRoomPct =
    ind?.bollinger && Number.isFinite(ind.bollinger.upper) && ind.bollinger.upper > price && price > 0
      ? ((ind.bollinger.upper - price) / price) * 100
      : 0;
  const atrExpansionRoomPct = atrPct * 2.35;

  const projectedMovePct = Number(
    Math.max(
      upsideTp1Pct,
      upsideTp2Pct * 0.85,
      resistanceRoomPct,
      bbUpperRoomPct,
      atrExpansionRoomPct
    ).toFixed(2)
  );
  const headroomRatio = Number((projectedMovePct / safeTarget).toFixed(2));
  const minAtrForTarget = Math.max(0.18, Math.min(0.6, safeTarget * 0.18));

  if (safeTarget <= roundTripCostPct + 0.04) {
    return {
      feasible: false,
      targetProfitPct: safeTarget,
      projectedMovePct,
      headroomRatio,
      atrPct,
      roundTripCostPct,
      reasonAr: `الهدف (+${safeTarget}%) لا يغطي الرسوم (${roundTripCostPct}%)`,
      reasonEn: `Target (+${safeTarget}%) barely covers fees (${roundTripCostPct}%)`,
    };
  }

  if (atrPct < minAtrForTarget) {
    return {
      feasible: false,
      targetProfitPct: safeTarget,
      projectedMovePct,
      headroomRatio,
      atrPct,
      roundTripCostPct,
      reasonAr: `تذبذب العملة (${atrPct.toFixed(2)}% ATR) أبطأ من تحقيق هدف +${safeTarget}%`,
      reasonEn: `Volatility (${atrPct.toFixed(2)}% ATR) too flat to hit +${safeTarget}% cleanly`,
    };
  }

  if (projectedMovePct < safeTarget) {
    return {
      feasible: false,
      targetProfitPct: safeTarget,
      projectedMovePct,
      headroomRatio,
      atrPct,
      roundTripCostPct,
      reasonAr: `المجال الفني المتاح (+${projectedMovePct.toFixed(2)}%) أقل من الهدف (+${safeTarget}%)`,
      reasonEn: `Technical upside (+${projectedMovePct.toFixed(2)}%) below +${safeTarget}% target`,
    };
  }

  return {
    feasible: true,
    targetProfitPct: safeTarget,
    projectedMovePct,
    headroomRatio,
    atrPct,
    roundTripCostPct,
    reasonAr: `قدرة تحقيق +${safeTarget}% متاحة (مدى فني +${projectedMovePct.toFixed(1)}% · ATR ${atrPct.toFixed(2)}%)`,
    reasonEn: `Can achieve +${safeTarget}% (room +${projectedMovePct.toFixed(1)}% · ATR ${atrPct.toFixed(2)}%)`,
  };
}

export interface SmartScalpCandidate {
  symbol: string;
  baseAsset: string;
  timeframe: Timeframe;
  smartScore: number;
  intelScore: number;
  scalpScore: number;
  strategyKey: string;
  strategyLabelAr: string;
  strategyLabelEn: string;
  signalOrigin: 'telegram_verified' | 'intelligence_center' | 'smart_algorithm';
  isFamousScalpPair?: boolean;
  alignedStrategiesCount: number;
  pillarsPassed: number;
  pillarsTotal: number;
  eligibleForIntelligence: boolean;
  price: number;
  entryPrice: number;
  suggestedProfitPct: number;
  targetProfitPct: number;
  projectedMovePct: number;
  selectionTier: 'tier1_confluence' | 'tier2_target_capable';
  reasonAr: string;
  reasonEn: string;
  scanResult: UnifiedScanResult;
  opportunity: PaperStrategyOpportunity | null;
  suggestedCoin: SuggestedScalpCoin | null;
}

export interface SmartScalpSelectionOptions {
  feePct?: number;
  minScore?: number;
  targetProfitPct?: number;
  openSymbols?: Set<string>;
  cooldownLastAtBySymbol?: Map<string, number>;
  cooldownMs?: number;
  lossCooldownLastAtBySymbol?: Map<string, number>;
  lossCooldownMs?: number;
  btcRegime?: BtcRegimeSnapshot | null;
  respectBtcGuard?: boolean;
  verifiedSignals?: VerifiedExternalSignalRef[];
  prioritizeVerifiedSignals?: boolean;
  nowMs?: number;
  limit?: number;
}

/**
 * Smart Algorithmic Coin Selection Engine:
 * Monitors ALL scanned coins across ALL in-script strategy engines + Opportunity Intelligence Center:
 * - Tier 1: High-confluence Telegram/Intelligence & MTF setups
 * - Tier 2: Target-capable active setups across the full market scan that pass Spot safety
 *   checks and have the technical upside room & volatility to achieve the user's targetProfitPct.
 */
export function rankSmartAutoScalpCandidates(
  results: UnifiedScanResult[],
  options: SmartScalpSelectionOptions = {}
): SmartScalpCandidate[] {
  if (!Array.isArray(results) || results.length === 0) return [];

  const feePct = Number.isFinite(options.feePct) ? Math.max(0, Number(options.feePct)) : 0.1;
  const minScore = options.minScore ?? 64;
  const targetProfitPct = Math.max(0.3, Math.min(20, Number(options.targetProfitPct) || 1.2));
  const openSymbols = options.openSymbols ?? new Set<string>();
  const cooldownMap = options.cooldownLastAtBySymbol ?? new Map<string, number>();
  const cooldownMs = options.cooldownMs ?? 20_000;
  const lossCooldownMap = options.lossCooldownLastAtBySymbol ?? new Map<string, number>();
  const lossCooldownMs = options.lossCooldownMs ?? 900_000;
  const respectBtcGuard = options.respectBtcGuard !== false;
  const btcRegime = options.btcRegime ?? null;
  const prioritizeVerified = options.prioritizeVerifiedSignals !== false;
  const nowMs = options.nowMs ?? Date.now();
  const limit = options.limit ?? 12;

  const verifiedMap = new Map<string, VerifiedExternalSignalRef>();
  if (prioritizeVerified && Array.isArray(options.verifiedSignals)) {
    for (const sig of options.verifiedSignals) {
      const sym = (sig?.symbol || '').trim().toUpperCase();
      if (!sym) continue;
      const existing = verifiedMap.get(sym);
      if (
        !existing ||
        (sig.origin === 'telegram_verified' && existing.origin !== 'telegram_verified') ||
        (sig.origin === existing.origin && sig.score > existing.score)
      ) {
        verifiedMap.set(sym, { ...sig, symbol: sym });
      }
    }
  }

  const btcAltBlocked =
    respectBtcGuard &&
    Boolean(btcRegime && (btcRegime.blockNewAltcoinAlerts || btcRegime.regime === 'risk_off'));

  // 1. Pull scored Opportunity Intelligence Center candidates (uses multi-strategy & 6 pillars)
  const intelList = extractTopStrategyOpportunities(results, {
    mode: 'smart_confluence',
    minScore: Math.max(58, minScore - 6),
    feePct,
    openSymbols,
    cooldownLastAtBySymbol: cooldownMap,
    cooldownMs,
    lossCooldownLastAtBySymbol: lossCooldownMap,
    lossCooldownMs,
    btcRegime,
    respectBtcGuard,
    nowMs,
    limit: 60,
  });
  const intelBySymbol = new Map(intelList.map((opp) => [opp.symbol, opp]));

  // 2. Pull dedicated scalping volatility/liquidity candidates
  const scalpList = extractSuggestedScalpingCoins(results, {
    feePct,
    limit: 50,
  });
  const scalpBySymbol = new Map(scalpList.map((coin) => [coin.symbol, coin]));

  const ranked: SmartScalpCandidate[] = [];

  for (const r of results) {
    if (!r || !r.symbol?.endsWith('USDT') || isLeveragedTokenSymbol(r.symbol)) continue;
    if (!Number.isFinite(r.price) || r.price <= 0) continue;
    if (openSymbols.has(r.symbol)) continue;
    if (btcAltBlocked && r.symbol !== 'BTCUSDT') continue;

    const lastCooldown = cooldownMap.get(r.symbol) || 0;
    if (lastCooldown > 0 && lastCooldown >= nowMs - cooldownMs) continue;
    const lastLoss = lossCooldownMap.get(r.symbol) || 0;
    if (lossCooldownMs > 0 && lastLoss >= nowMs - lossCooldownMs) continue;

    // Spot safety & liquidity baseline across ALL coins
    if (!Number.isFinite(r.quoteVolume) || r.quoteVolume < 500_000) continue;
    if (r.riskLevel === 'high') continue;

    const spread = r.ignition?.spreadPct ?? null;
    if (spread !== null && spread > 0.22) continue;

    if (r.preExplosion?.squeeze?.illiquidDeadMarket) continue;
    if (r.earlyDetection?.classification === 'Failed Breakout') continue;

    const trapCheck = evaluateOrderFlowTrapGuard(r);
    if (!trapCheck.ok) continue;

    const timingCheck = evaluateEntryTimingPullback(r);
    if (!timingCheck.ok) continue;

    const opp = intelBySymbol.get(r.symbol) ?? null;
    if (opp && (opp.filterCategory === 'btc_guard' || opp.filterCategory === 'divergence_trap')) {
      continue;
    }

    // Must actually be able to achieve the user's configured target profit %
    const feasibility = evaluateTargetProfitFeasibility(r, targetProfitPct, feePct);
    if (!feasibility.feasible) continue;

    const ind = r.primaryIndicators;
    const rsi = ind?.rsi ?? 50;
    const volRatio = ind?.volumeRatio20 ?? 1;
    const takerBuy = r.ignition?.takerBuyPct ?? 50;
    const obBuy = r.ignition?.orderbookBuyPct;

    const setupCheck = evaluatePinnedCoinScalpSetup(r, {
      symbol: r.symbol,
      btcRegime,
      respectBtcGuard,
      liveSpreadPct: spread,
    });
    const chopCheck = evaluateAntiChopGuard(r);
    const mtfCheck = evaluateMtf5m15m1hAlignment(r);
    const strictScalp = selectBestPaperScalpingSetup(r);
    const suggested = scalpBySymbol.get(r.symbol) ?? null;

    const s3 = r.scalpingByTimeframe?.['3m']?.score ?? 0;
    const s5 = r.scalpingByTimeframe?.['5m']?.score ?? 0;
    const s15 = r.scalpingByTimeframe?.['15m']?.score ?? 0;
    const bestScalpTfScore = Math.max(
      s3,
      s5,
      s15,
      r.scalping?.score ?? 0,
      r.scalpingExplosion?.score ?? 0
    );
    const bestStrategyScore = Math.max(
      bestScalpTfScore,
      r.preExplosion?.preExplosionScore ?? 0,
      r.preBreakout?.score ?? 0,
      r.breakout?.score ?? 0,
      r.momentum?.score ?? 0,
      r.earlyDetection?.score ?? 0
    );

    const intelScore = opp
      ? opp.compositeScore
      : Math.round(r.reliabilityScore ?? r.totalScore ?? bestStrategyScore);
    const scalpScore = Math.max(
      strictScalp?.combinedScore ?? 0,
      suggested?.scalpScore ?? 0,
      setupCheck.score,
      Math.round(bestScalpTfScore)
    );
    const distinctStrats = opp?.alignedStrategiesCount ?? countDistinctAlignedStrategies(r);
    const pillarsPassed = opp?.pillars ? opp.pillars.filter((p) => p.passed).length : 0;
    const pillarsTotal = opp?.pillars?.length ?? 6;
    const eligibleForIntelligence = Boolean(opp?.eligibleForAuto);

    const verifiedRef = verifiedMap.get(r.symbol);
    const isVerifiedSignal = Boolean(verifiedRef);

    const isTier1Confluence =
      r.quoteVolume >= 1_000_000 &&
      (spread === null || spread <= 0.25) &&
      setupCheck.ok &&
      ((isVerifiedSignal && (verifiedRef?.score ?? 0) >= 65) ||
        (chopCheck.ok &&
          mtfCheck.ok &&
          (eligibleForIntelligence || (scalpScore >= 72 && distinctStrats >= 2 && intelScore >= 68))));

    // Tier 2 monitors target-capable setups with strict anti-chop, buyer flow, and minimum score quality
    const buyerFloorOk =
      takerBuy >= 50 ||
      (obBuy !== null && obBuy !== undefined && obBuy >= 51) ||
      Boolean(r.mtf?.aligned) ||
      (rsi <= 44 && Boolean(ind?.macd?.improving));

    const activityFloorOk =
      volRatio >= 0.85 || feasibility.atrPct >= Math.max(0.45, targetProfitPct * 0.45);

    const scoreFloorOk =
      isVerifiedSignal ||
      bestStrategyScore >= 55 ||
      scalpScore >= 55 ||
      (r.reliabilityScore ?? r.totalScore ?? 0) >= 66;

    const tier2NoChop =
      chopCheck.ok ||
      (!r.preExplosion?.mtfMatrix?.hasConflict &&
        !r.preExplosion?.squeeze?.illiquidDeadMarket &&
        (ind?.atrPct ?? 0) >= 0.25 &&
        (ind?.ema21SlopePct ?? 0) >= -0.05 &&
        (ind?.upperWickRatio ?? 0) <= 0.55);

    const isTier2TargetCapable =
      !isTier1Confluence && tier2NoChop && buyerFloorOk && activityFloorOk && scoreFloorOk;

    if (!isTier1Confluence && !isTier2TargetCapable) {
      continue;
    }

    const selectionTier: SmartScalpCandidate['selectionTier'] = isTier1Confluence
      ? 'tier1_confluence'
      : 'tier2_target_capable';

    const confluenceBonus =
      distinctStrats >= 4 ? 4 : distinctStrats >= 3 ? 2 : distinctStrats >= 2 ? 1 : 0;
    const intelBonus = eligibleForIntelligence ? 5 : isTier1Confluence ? 2 : 0;
    const pillarBonus = pillarsTotal > 0 ? Math.round((pillarsPassed / pillarsTotal) * 5) : 0;
    const pullbackBonus = timingCheck.isHealthyPullback ? 2 : 0;
    const tightSpreadBonus = spread !== null && spread <= 0.08 ? 1 : 0;
    const headroomBonus =
      feasibility.headroomRatio >= 1.8 ? 2 : feasibility.headroomRatio >= 1.25 ? 1 : 0;
    const verifiedBonus =
      verifiedRef?.origin === 'telegram_verified'
        ? 8
        : verifiedRef?.origin === 'intelligence_center'
          ? 5
          : 0;
    const isFamousPair = isFamousVolatileScalpPair(r.symbol);
    const famousBonus = isFamousPair ? 3 : 0;

    const smartScore = Math.min(
      100,
      Math.max(
        verifiedRef?.origin === 'telegram_verified' ? verifiedRef.score : 0,
        Math.round(
          intelScore * 0.4 +
            scalpScore * 0.32 +
            bestStrategyScore * 0.12 +
            confluenceBonus +
            intelBonus +
            pillarBonus +
            pullbackBonus +
            tightSpreadBonus +
            headroomBonus +
            verifiedBonus +
            famousBonus
        )
      )
    );

    const signalOrigin: SmartScalpCandidate['signalOrigin'] =
      verifiedRef?.origin === 'telegram_verified'
        ? 'telegram_verified'
        : verifiedRef?.origin === 'intelligence_center' || eligibleForIntelligence
          ? 'intelligence_center'
          : 'smart_algorithm';

    const refEntry =
      verifiedRef?.entryPrice && verifiedRef.entryPrice > 0
        ? verifiedRef.entryPrice
        : r.referenceLevels?.entryPrice && r.referenceLevels.entryPrice > 0
          ? r.referenceLevels.entryPrice
          : opp?.entryPrice && opp.entryPrice > 0
            ? opp.entryPrice
            : suggested?.entryPrice && suggested.entryPrice > 0
              ? suggested.entryPrice
              : r.price;

    const timeframe: Timeframe =
      verifiedRef?.timeframe ||
      strictScalp?.timeframe ||
      opp?.timeframe ||
      suggested?.timeframe ||
      (s5 >= s3 && s5 >= s15 ? '5m' : s3 >= s15 ? '3m' : '15m');

    const strategyKey =
      verifiedRef?.strategyKey ||
      opp?.strategyKey ||
      (strictScalp ? 'scalpingExplosion' : 'scalping');
    const strategyLabelAr =
      verifiedRef?.origin === 'telegram_verified'
        ? `تليجرام موثق · ${verifiedRef.strategyLabelAr || opp?.strategyLabelAr || 'إشارة مؤكدة'}`
        : verifiedRef?.origin === 'intelligence_center'
          ? `مركز الذكاء · ${verifiedRef.strategyLabelAr || opp?.strategyLabelAr || 'أعلى توافق'}`
          : opp
            ? `${opp.strategyLabelAr} + الفرص الذكية`
            : isTier1Confluence
              ? 'خوارزمية السكالبينغ الذكية'
              : 'مرشح قادر على تحقيق الهدف';
    const strategyLabelEn =
      verifiedRef?.origin === 'telegram_verified'
        ? `Telegram Verified · ${verifiedRef.strategyLabelEn || opp?.strategyLabelEn || 'Confirmed Alert'}`
        : verifiedRef?.origin === 'intelligence_center'
          ? `Intel Center · ${verifiedRef.strategyLabelEn || opp?.strategyLabelEn || 'Top Confluence'}`
          : opp
            ? `${opp.strategyLabelEn} + Opportunity Intelligence`
            : isTier1Confluence
              ? 'Smart Scalping Algorithm'
              : 'Target-Capable Scanner Pick';

    const suggestedProfitPct =
      suggested?.suggestedProfitPct ??
      Number(
        Math.max(
          feePct * 2 + 0.65,
          Math.min(2.8, feasibility.atrPct * 1.15)
        ).toFixed(1)
      );

    const reasonAr =
      signalOrigin === 'telegram_verified'
        ? `إشارة مرسلة لتليجرام (${smartScore}/100 · مدى +${feasibility.projectedMovePct.toFixed(1)}%) — هدف محدد +${targetProfitPct}%`
        : isTier1Confluence
          ? opp
            ? `${opp.strategyLabelAr} (${smartScore}/100 · ${pillarsPassed}/${pillarsTotal} أركان · مدى +${feasibility.projectedMovePct.toFixed(1)}%)`
            : `${setupCheck.reasonAr} · ${feasibility.reasonAr}`
          : `${feasibility.reasonAr} · شراء ${takerBuy.toFixed(0)}% · تقييم ${smartScore}/100`;

    const reasonEn =
      signalOrigin === 'telegram_verified'
        ? `Telegram verified alert (${smartScore}/100 · room +${feasibility.projectedMovePct.toFixed(1)}%) — exact +${targetProfitPct}% TP`
        : isTier1Confluence
          ? opp
            ? `${opp.strategyLabelEn} (${smartScore}/100 · ${pillarsPassed}/${pillarsTotal} pillars · room +${feasibility.projectedMovePct.toFixed(1)}%)`
            : `${setupCheck.reasonEn} · ${feasibility.reasonEn}`
          : `${feasibility.reasonEn} · Buy ${takerBuy.toFixed(0)}% · Score ${smartScore}/100`;

    ranked.push({
      symbol: r.symbol,
      baseAsset: r.baseAsset,
      timeframe,
      smartScore,
      intelScore,
      scalpScore,
      strategyKey,
      strategyLabelAr,
      strategyLabelEn,
      signalOrigin,
      isFamousScalpPair: isFamousPair,
      alignedStrategiesCount: distinctStrats,
      pillarsPassed,
      pillarsTotal,
      eligibleForIntelligence: eligibleForIntelligence || signalOrigin !== 'smart_algorithm',
      price: r.price,
      entryPrice: refEntry,
      suggestedProfitPct,
      targetProfitPct: feasibility.targetProfitPct,
      projectedMovePct: feasibility.projectedMovePct,
      selectionTier,
      reasonAr,
      reasonEn,
      scanResult: r,
      opportunity: opp
        ? { ...opp, signalOrigin }
        : null,
      suggestedCoin: suggested,
    });
  }

  const originRank = (o: SmartScalpCandidate['signalOrigin']) =>
    o === 'telegram_verified' ? 2 : o === 'intelligence_center' ? 1 : 0;
  const verifiedTier = (c: SmartScalpCandidate) => {
    const v = verifiedMap.get(c.symbol);
    if (v?.origin === 'telegram_verified' || c.signalOrigin === 'telegram_verified') return 3;
    if (v?.origin === 'intelligence_center') return 2;
    if (c.signalOrigin === 'intelligence_center') return 1;
    return 0;
  };

  return ranked
    .sort((a, b) => {
      if (prioritizeVerified) {
        const vtDiff = verifiedTier(b) - verifiedTier(a);
        if (vtDiff !== 0) return vtDiff;
      }
      if (prioritizeVerified && a.signalOrigin !== b.signalOrigin) {
        return originRank(b.signalOrigin) - originRank(a.signalOrigin);
      }
      if (a.selectionTier !== b.selectionTier) {
        return a.selectionTier === 'tier1_confluence' ? -1 : 1;
      }
      if (a.eligibleForIntelligence !== b.eligibleForIntelligence) {
        return a.eligibleForIntelligence ? -1 : 1;
      }
      if (b.smartScore !== a.smartScore) {
        return b.smartScore - a.smartScore;
      }
      if (Boolean(b.isFamousScalpPair) !== Boolean(a.isFamousScalpPair)) {
        return b.isFamousScalpPair ? 1 : -1;
      }
      return (
        b.projectedMovePct - a.projectedMovePct ||
        b.pillarsPassed - a.pillarsPassed ||
        b.scalpScore - a.scalpScore ||
        b.smartScore - a.smartScore ||
        b.intelScore - a.intelScore ||
        b.scanResult.quoteVolume - a.scanResult.quoteVolume
      );
    })
    .slice(0, limit);
}

export function selectSmartAutoScalpCandidate(
  results: UnifiedScanResult[],
  options: SmartScalpSelectionOptions = {}
): SmartScalpCandidate | null {
  return rankSmartAutoScalpCandidates(results, { ...options, limit: 1 })[0] ?? null;
}

export type SmartSniperState =
  | 'sniper_triggered'
  | 'momentum_ignition_entry'
  | 'waiting_pullback'
  | 'waiting_support_hold'
  | 'waiting_buyer_flow'
  | 'blocked_guard';

export interface SmartScalpSniperResult {
  ready: boolean;
  snipeState: SmartSniperState;
  targetEntryPrice: number;
  distancePct: number;
  timeframe: Timeframe;
  score: number;
  reasonAr: string;
  reasonEn: string;
}

/**
 * Analyzes a chosen scalping coin thoroughly before execution so the engine NEVER
 * blindly buys extended pumps — waiting for optimal pullback OR entering early (≤+1.25%)
 * only when upward momentum, taker buy dominance, volume surge, and headroom are confirmed.
 */
export function evaluateSmartScalpSniperEntry(params: {
  result: UnifiedScanResult;
  livePrice: number;
  liveSpreadPct?: number | null;
  btcRegime?: BtcRegimeSnapshot | null;
  respectBtcGuard?: boolean;
  opportunity?: PaperStrategyOpportunity | null;
  targetProfitPct?: number;
  feePct?: number;
  earlyMomentumEntryEnabled?: boolean;
  isVerifiedSignal?: boolean;
}): SmartScalpSniperResult {
  const {
    result,
    livePrice,
    liveSpreadPct,
    btcRegime,
    respectBtcGuard,
    opportunity,
    targetProfitPct,
    feePct,
    earlyMomentumEntryEnabled,
    isVerifiedSignal,
  } = params;
  const sym = result.symbol.toUpperCase();
  const isAltcoin = sym !== 'BTCUSDT';

  const ind = result.primaryIndicators;
  const refEntry =
    result.referenceLevels?.entryPrice && result.referenceLevels.entryPrice > 0
      ? result.referenceLevels.entryPrice
      : opportunity?.entryPrice && opportunity.entryPrice > 0
        ? opportunity.entryPrice
        : 0;

  const anchors = ind
    ? [ind.ema9, ind.vwap, ind.ema21].filter(
        (v): v is number =>
          typeof v === 'number' &&
          Number.isFinite(v) &&
          v > 0 &&
          v <= livePrice * 1.005 &&
          v >= livePrice * 0.97
      )
    : [];

  let targetEntryPrice = refEntry > 0 ? refEntry : result.price;
  if (refEntry <= 0 && anchors.length > 0) {
    targetEntryPrice = Math.max(...anchors);
  } else if (
    anchors.length > 0 &&
    refEntry >= result.price * 0.999 &&
    ((ind?.rsi ?? 50) >= 60 || livePrice > Math.max(...anchors) * 1.0045)
  ) {
    targetEntryPrice = Math.min(refEntry, Math.max(...anchors));
  }

  const distNow =
    targetEntryPrice > 0 && livePrice > 0
      ? Number((((livePrice - targetEntryPrice) / targetEntryPrice) * 100).toFixed(2))
      : 0;

  const fallbackTf: Timeframe =
    opportunity?.timeframe || result.scalping?.timeframe || '5m';
  const fallbackScore = Math.round(
    Math.max(
      result.scalping?.score ?? 0,
      result.scalpingExplosion?.score ?? 0,
      opportunity?.compositeScore ?? 0,
      result.totalScore ?? 60
    )
  );

  if (
    respectBtcGuard !== false &&
    btcRegime &&
    (btcRegime.blockNewAltcoinAlerts || btcRegime.regime === 'risk_off') &&
    isAltcoin
  ) {
    return {
      ready: false,
      snipeState: 'blocked_guard',
      targetEntryPrice,
      distancePct: distNow,
      timeframe: fallbackTf,
      score: 0,
      reasonAr: 'درع البيتكوين (Risk-Off): إيقاف مؤقت للعملات البديلة لحين استقرار BTC',
      reasonEn: 'BTC Risk-Off guard paused altcoin entries',
    };
  }

  const spread = liveSpreadPct ?? result.ignition?.spreadPct;
  if (spread !== null && spread !== undefined && spread > 0.35) {
    return {
      ready: false,
      snipeState: 'blocked_guard',
      targetEntryPrice,
      distancePct: distNow,
      timeframe: fallbackTf,
      score: Math.min(45, fallbackScore),
      reasonAr: `السبريد مرتفع حالياً (${spread.toFixed(2)}%) — بانتظار تضييق السيولة`,
      reasonEn: `Spread elevated (${spread.toFixed(2)}%) — waiting for tighter book`,
    };
  }

  const trapCheck = evaluateOrderFlowTrapGuard(result);
  if (!trapCheck.ok) {
    return {
      ready: false,
      snipeState: 'blocked_guard',
      targetEntryPrice,
      distancePct: distNow,
      timeframe: fallbackTf,
      score: 42,
      reasonAr: trapCheck.reasonAr || 'إشارة تصريف أو مصيدة سيولة — انتظار تصحيح آمن',
      reasonEn: trapCheck.reasonEn || 'Distribution / trap detected — waiting for clean setup',
    };
  }

  if (result.preExplosion?.squeeze?.illiquidDeadMarket || (ind?.atrPct !== undefined && ind.atrPct > 0 && ind.atrPct < 0.16)) {
    return {
      ready: false,
      snipeState: 'blocked_guard',
      targetEntryPrice,
      distancePct: distNow,
      timeframe: fallbackTf,
      score: 40,
      reasonAr: 'حركة العملة ضعيفة جداً حالياً ولا تغطي هدف الربح',
      reasonEn: 'Volatility too dead to cover target profit',
    };
  }

  let feasibilityHeadroom = 1.5;
  if (targetProfitPct !== undefined) {
    const feasibility = evaluateTargetProfitFeasibility(result, targetProfitPct, feePct);
    feasibilityHeadroom = feasibility.headroomRatio;
    if (!feasibility.feasible) {
      return {
        ready: false,
        snipeState: 'blocked_guard',
        targetEntryPrice,
        distancePct: distNow,
        timeframe: fallbackTf,
        score: fallbackScore,
        reasonAr: feasibility.reasonAr,
        reasonEn: feasibility.reasonEn,
      };
    }
  }

  const timingCheck = evaluateEntryTimingPullback(result);
  if (!timingCheck.ok) {
    return {
      ready: false,
      snipeState: 'waiting_pullback',
      targetEntryPrice,
      distancePct: distNow,
      timeframe: fallbackTf,
      score: fallbackScore,
      reasonAr: timingCheck.reasonAr || 'بانتظار تهدئة السعر للقنص',
      reasonEn: timingCheck.reasonEn || 'Waiting for pullback to sniper entry zone',
    };
  }

  const takerBuy = result.ignition?.takerBuyPct ?? 50;
  const obBuy = result.ignition?.orderbookBuyPct;
  const rsiVal = ind?.rsi ?? 55;
  const volRatioVal = ind?.volumeRatio20 ?? result.scalpingExplosion?.volumeSurgeRatio ?? 1;
  const macdPositiveOrImproving = Boolean(
    ind?.macd?.improving || (ind?.macd?.histogram !== undefined && ind.macd.histogram > 0)
  );
  const emaCrossPositive = Boolean(ind?.ema9 && ind?.ema21 && ind.ema9 >= ind.ema21);
  const bestScalpScoreVal = Math.max(
    result.scalping?.score ?? 0,
    result.scalpingExplosion?.score ?? 0,
    opportunity?.compositeScore ?? 0
  );
  const strongConfluence =
    (result.ignition?.alignedStrategiesCount ?? 0) >= 2 ||
    bestScalpScoreVal >= 64 ||
    result.ignition?.stage === 'ignition_entry' ||
    result.ignition?.stage === 'pre_ignition' ||
    result.scalpingExplosion?.phase === 'exploding_now' ||
    result.scalpingExplosion?.phase === 'ignition_starting' ||
    result.breakout?.phase === 'confirmed_breakout' ||
    Boolean(isVerifiedSignal);
  const strongBuyFlow =
    takerBuy >= 50.2 && (obBuy === null || obBuy === undefined || obBuy >= 47.5);
  const confirmedUpwardMomentum =
    Boolean(earlyMomentumEntryEnabled) &&
    strongConfluence &&
    strongBuyFlow &&
    volRatioVal >= 0.9 &&
    rsiVal < 70 &&
    (macdPositiveOrImproving || emaCrossPositive) &&
    feasibilityHeadroom >= 0.9;

  const priceTrigger = evaluateScalpEntryPriceTrigger({
    livePrice,
    targetEntryPrice,
    atrPct: ind?.atrPct,
    allowMomentumPreEntry: confirmedUpwardMomentum,
    maxMomentumChasePct: 1.25,
  });
  if (!priceTrigger.ready) {
    return {
      ready: false,
      snipeState: priceTrigger.distancePct < -2.5 ? 'waiting_support_hold' : 'waiting_pullback',
      targetEntryPrice: priceTrigger.targetEntryPrice,
      distancePct: priceTrigger.distancePct,
      timeframe: fallbackTf,
      score: fallbackScore,
      reasonAr: priceTrigger.reasonAr,
      reasonEn: priceTrigger.reasonEn,
    };
  }

  const oversoldTurningUp = (ind?.rsi ?? 55) <= 48 && Boolean(ind?.macd?.improving);
  if (
    takerBuy < 48.5 &&
    (obBuy === null || obBuy === undefined || obBuy < 50) &&
    !oversoldTurningUp
  ) {
    return {
      ready: false,
      snipeState: 'waiting_buyer_flow',
      targetEntryPrice: priceTrigger.targetEntryPrice,
      distancePct: priceTrigger.distancePct,
      timeframe: fallbackTf,
      score: fallbackScore,
      reasonAr: `السعر داخل منطقة الدخول لكن ضغط الشراء (${takerBuy.toFixed(0)}%) قيد التشكل — بانتظار تأكيد السيولة`,
      reasonEn: `Price at entry zone, waiting for buyer absorption confirmation (Taker Buy ${takerBuy.toFixed(0)}%)`,
    };
  }

  const viaEarlyMomentum =
    confirmedUpwardMomentum && priceTrigger.distancePct > priceTrigger.maxAllowedAbovePct;
  return {
    ready: true,
    snipeState: viaEarlyMomentum ? 'momentum_ignition_entry' : 'sniper_triggered',
    targetEntryPrice: priceTrigger.targetEntryPrice,
    distancePct: priceTrigger.distancePct,
    timeframe: fallbackTf,
    score: Math.max(fallbackScore, opportunity?.compositeScore ?? 0),
    reasonAr: viaEarlyMomentum
      ? `زخم صعود مؤكد — دخول مبكر قبل الهدف (+${priceTrigger.distancePct.toFixed(2)}% مع شراء ${takerBuy.toFixed(0)}%)`
      : `تم قنص نقطة الدخول المثالية (${priceTrigger.distancePct >= 0 ? '+' : ''}${priceTrigger.distancePct.toFixed(2)}%) بتأكيد إمكانية تحقيق الهدف`,
    reasonEn: viaEarlyMomentum
      ? `Confirmed upward momentum — early entry (+${priceTrigger.distancePct.toFixed(2)}%, Buy ${takerBuy.toFixed(0)}%)`
      : `Sniped optimal entry zone (${priceTrigger.distancePct >= 0 ? '+' : ''}${priceTrigger.distancePct.toFixed(2)}%) with target-profit & flow confirmation`,
  };
}

export type AutoScannerStage =
  | 'blocked_no_balance'
  | 'scanning_for_threshold'
  | 'waiting_optimal_entry'
  | 'ready_to_execute';

export interface ConditionBasedAutoScannerInput {
  balance: AutoBalanceGateInput;
  results: UnifiedScanResult[];
  liveTickers?: Map<string, { lastPrice: number; updatedAt: number; spreadPct?: number | null }>;
  strategyThreshold?: number;
  targetProfitPct?: number;
  feePct?: number;
  openSymbols?: Set<string>;
  cooldownLastAtBySymbol?: Map<string, number>;
  cooldownMs?: number;
  lossCooldownLastAtBySymbol?: Map<string, number>;
  lossCooldownMs?: number;
  btcRegime?: BtcRegimeSnapshot | null;
  respectBtcGuard?: boolean;
  pinnedSymbol?: string;
  verifiedSignals?: VerifiedExternalSignalRef[];
  prioritizeVerifiedSignals?: boolean;
  earlyMomentumEntryEnabled?: boolean;
  maxTickerAgeMs?: number;
  nowMs?: number;
}

export interface ConditionBasedAutoScannerResult {
  stage: AutoScannerStage;
  shouldExecute: boolean;
  balanceConfirmed: boolean;
  availableUsdt: number | null;
  requiredOrderUsd: number;
  strategyThreshold: number;
  thresholdMetCount: number;
  targetSymbol: string | null;
  selectedCandidate: SmartScalpCandidate | null;
  sniper: SmartScalpSniperResult | null;
  livePrice: number | null;
  optimalEntryPrice: number | null;
  distancePct: number | null;
  candidateScore: number | null;
  reasonAr: string;
  reasonEn: string;
}

/**
 * Condition-Based Auto-Scanner:
 * 1. Confirms available USDT balance (Paper cash OR Live Binance Spot free USDT).
 * 2. Scans high-potential coins and enforces an explicit strategy analysis threshold.
 * 3. Evaluates optimal entry anchors & buyer-flow confirmation, waiting for optimal entry
 *    rather than executing immediate blind market entries.
 */
export function evaluateConditionBasedAutoScanner(
  input: ConditionBasedAutoScannerInput
): ConditionBasedAutoScannerResult {
  const safeThreshold = Math.max(50, Math.min(95, Number(input.strategyThreshold) || 64));
  const safeTargetPct = Math.max(0.25, Math.min(20, Number(input.targetProfitPct) || 1.2));
  const feePct = Number.isFinite(input.feePct) ? Math.max(0, Number(input.feePct)) : 0.1;
  const nowMs = input.nowMs ?? Date.now();
  const maxTickerAgeMs = input.maxTickerAgeMs ?? 120_000;
  const respectBtcGuard = input.respectBtcGuard !== false;
  const earlyMomentumEntryEnabled = input.earlyMomentumEntryEnabled !== false;

  // Condition 1: Strict USDT balance confirmation
  const balanceGate = validateAutoTradingBalanceGate(input.balance);
  if (!balanceGate.ok) {
    return {
      stage: 'blocked_no_balance',
      shouldExecute: false,
      balanceConfirmed: false,
      availableUsdt: balanceGate.availableBalanceUsd,
      requiredOrderUsd: balanceGate.requiredOrderUsd,
      strategyThreshold: safeThreshold,
      thresholdMetCount: 0,
      targetSymbol: null,
      selectedCandidate: null,
      sniper: null,
      livePrice: null,
      optimalEntryPrice: null,
      distancePct: null,
      candidateScore: null,
      reasonAr: balanceGate.reasonAr,
      reasonEn: balanceGate.reasonEn,
    };
  }

  // Condition 2: High-potential coin ranking + explicit strategy analysis threshold check
  const ranked = rankSmartAutoScalpCandidates(input.results, {
    feePct,
    minScore: safeThreshold,
    targetProfitPct: safeTargetPct,
    openSymbols: input.openSymbols,
    cooldownLastAtBySymbol: input.cooldownLastAtBySymbol,
    cooldownMs: input.cooldownMs,
    lossCooldownLastAtBySymbol: input.lossCooldownLastAtBySymbol,
    lossCooldownMs: input.lossCooldownMs,
    btcRegime: input.btcRegime,
    respectBtcGuard,
    verifiedSignals: input.verifiedSignals,
    prioritizeVerifiedSignals: input.prioritizeVerifiedSignals,
    nowMs,
    limit: 20,
  });

  const normalizedPin = input.pinnedSymbol ? normalizeUsdtSymbol(input.pinnedSymbol) : '';
  const scoped = normalizedPin ? ranked.filter((c) => c.symbol === normalizedPin) : ranked;
  const thresholdMet = scoped.filter((c) => c.smartScore >= safeThreshold);

  if (thresholdMet.length === 0) {
    const closest = scoped[0] ?? ranked[0] ?? null;
    const btcAltBlocked =
      respectBtcGuard &&
      Boolean(
        input.btcRegime &&
          (input.btcRegime.blockNewAltcoinAlerts || input.btcRegime.regime === 'risk_off')
      );

    const btcBlockedCount = btcAltBlocked
      ? input.results.filter((r) => r.symbol !== 'BTCUSDT' && !isLeveragedTokenSymbol(r.symbol)).length
      : 0;

    return {
      stage: 'scanning_for_threshold',
      shouldExecute: false,
      balanceConfirmed: true,
      availableUsdt: balanceGate.availableBalanceUsd,
      requiredOrderUsd: balanceGate.requiredOrderUsd,
      strategyThreshold: safeThreshold,
      thresholdMetCount: 0,
      targetSymbol: null,
      selectedCandidate: null,
      sniper: null,
      livePrice: null,
      optimalEntryPrice: null,
      distancePct: null,
      candidateScore: closest ? closest.smartScore : null,
      reasonAr: btcAltBlocked
        ? `درع البيتكوين (Risk-Off) حجب ${btcBlockedCount} عملة بديلة مؤقتاً — الرصيد جاهز ($${balanceGate.availableBalanceUsd?.toFixed(2)}) وبانتظار استقرار BTC أو إيقاف الدرع يدوياً`
        : closest
          ? `تم تأكيد الرصيد ($${balanceGate.availableBalanceUsd?.toFixed(2)}) · مسح ${input.results.length} عملة — المتصدرة ${closest.symbol} (${closest.smartScore}/${safeThreshold}) بانتظار اكتمال الشروط`
          : `تم تأكيد الرصيد ($${balanceGate.availableBalanceUsd?.toFixed(2)}) · مسح ${input.results.length} عملة — بانتظار عملة تتجاوز العتبة (${safeThreshold}+) وتحقق +${safeTargetPct}%`,
      reasonEn: btcAltBlocked
        ? `BTC Risk-Off guard paused ${btcBlockedCount} altcoins — USDT confirmed ($${balanceGate.availableBalanceUsd?.toFixed(2)})`
        : closest
          ? `USDT confirmed ($${balanceGate.availableBalanceUsd?.toFixed(2)}) · Best candidate ${closest.symbol} (${closest.smartScore}/${safeThreshold}) awaiting setup`
          : `USDT confirmed ($${balanceGate.availableBalanceUsd?.toFixed(2)}) · Scanning ${input.results.length} coins for score ≥${safeThreshold} with +${safeTargetPct}% room`,
    };
  }

  // Condition 3: Optimal entry verification across qualified high-potential coins
  let bestWaiting: {
    cand: SmartScalpCandidate;
    livePrice: number;
    sniper: SmartScalpSniperResult;
  } | null = null;

  for (const cand of thresholdMet) {
    const liveEntry = input.liveTickers?.get(cand.symbol);
    const hasFreshWs =
      Boolean(liveEntry) &&
      Number.isFinite(liveEntry!.lastPrice) &&
      liveEntry!.lastPrice > 0 &&
      nowMs - liveEntry!.updatedAt <= maxTickerAgeMs;
    const scanAgeMs = cand.scanResult.updatedAt ? nowMs - cand.scanResult.updatedAt : 0;
    if (input.liveTickers && !hasFreshWs && scanAgeMs > 900_000) {
      continue;
    }
    const livePrice = hasFreshWs ? liveEntry!.lastPrice : cand.price;
    const isVerifiedSig = cand.signalOrigin !== 'smart_algorithm';
    const sniper = evaluateSmartScalpSniperEntry({
      result: cand.scanResult,
      livePrice,
      liveSpreadPct: hasFreshWs
        ? liveEntry?.spreadPct ?? cand.scanResult.ignition?.spreadPct ?? null
        : cand.scanResult.ignition?.spreadPct ?? null,
      btcRegime: input.btcRegime,
      respectBtcGuard,
      opportunity: cand.opportunity,
      targetProfitPct: safeTargetPct,
      feePct,
      earlyMomentumEntryEnabled,
      isVerifiedSignal: isVerifiedSig,
    });

    if (sniper.ready) {
      return {
        stage: 'ready_to_execute',
        shouldExecute: true,
        balanceConfirmed: true,
        availableUsdt: balanceGate.availableBalanceUsd,
        requiredOrderUsd: balanceGate.requiredOrderUsd,
        strategyThreshold: safeThreshold,
        thresholdMetCount: thresholdMet.length,
        targetSymbol: cand.symbol,
        selectedCandidate: cand,
        sniper,
        livePrice,
        optimalEntryPrice: sniper.targetEntryPrice,
        distancePct: sniper.distancePct,
        candidateScore: cand.smartScore,
        reasonAr: `تطابق جميع الشروط لـ ${cand.symbol} (${cand.smartScore}≥${safeThreshold}) — ${sniper.reasonAr}`,
        reasonEn: `All conditions met on ${cand.symbol} (${cand.smartScore}≥${safeThreshold}) — ${sniper.reasonEn}`,
      };
    }

    if (sniper.snipeState !== 'blocked_guard' && !bestWaiting) {
      bestWaiting = { cand, livePrice, sniper };
    }
  }

  if (bestWaiting) {
    const { cand, livePrice, sniper } = bestWaiting;
    return {
      stage: 'waiting_optimal_entry',
      shouldExecute: false,
      balanceConfirmed: true,
      availableUsdt: balanceGate.availableBalanceUsd,
      requiredOrderUsd: balanceGate.requiredOrderUsd,
      strategyThreshold: safeThreshold,
      thresholdMetCount: thresholdMet.length,
      targetSymbol: cand.symbol,
      selectedCandidate: cand,
      sniper,
      livePrice,
      optimalEntryPrice: sniper.targetEntryPrice,
      distancePct: sniper.distancePct,
      candidateScore: cand.smartScore,
      reasonAr: `عملة مؤهلة ${cand.symbol} (${cand.smartScore}≥${safeThreshold}) — ${sniper.reasonAr}`,
      reasonEn: `Qualified ${cand.symbol} (${cand.smartScore}≥${safeThreshold}) — ${sniper.reasonEn}`,
    };
  }

  return {
    stage: 'scanning_for_threshold',
    shouldExecute: false,
    balanceConfirmed: true,
    availableUsdt: balanceGate.availableBalanceUsd,
    requiredOrderUsd: balanceGate.requiredOrderUsd,
    strategyThreshold: safeThreshold,
    thresholdMetCount: thresholdMet.length,
    targetSymbol: thresholdMet[0]?.symbol ?? null,
    selectedCandidate: thresholdMet[0] ?? null,
    sniper: null,
    livePrice: thresholdMet[0]?.price ?? null,
    optimalEntryPrice: thresholdMet[0]?.entryPrice ?? null,
    distancePct: null,
    candidateScore: thresholdMet[0]?.smartScore ?? null,
    reasonAr: 'تم رصد عملات متجاوزة للحد — بانتظار تحديث السعر الحي وزوال حواجز السبريد أو الحماية',
    reasonEn: 'Threshold-qualified coins found — awaiting fresh live prices and clear safety guards',
  };
}

/**
 * Produces a transparent live inspection ledger of the top coins the Auto-Trader
 * is currently evaluating: score vs threshold, live price vs entry anchor, target feasibility,
 * and exact entry/wait/blocked verdict so the user sees why the bot enters or waits.
 */
export function evaluateAutoBotInspectionList(params: {
  results: UnifiedScanResult[];
  liveTickers?: Map<string, { lastPrice: number; updatedAt: number; spreadPct?: number | null }>;
  config: Pick<
    PaperPortfolioConfig,
    | 'minEntryScore'
    | 'feePct'
    | 'respectBtcGuard'
    | 'pinnedScalpEnabled'
    | 'pinnedScalpProfitPct'
    | 'targetProfitPct'
    | 'prioritizeVerifiedSignals'
    | 'earlyMomentumEntryEnabled'
  > & {
    orderSizeUsd?: number;
    useAdaptiveTargets?: boolean;
    targetMode?: 'technical' | 'percentage';
  };
  openSymbols?: Set<string>;
  btcRegime?: BtcRegimeSnapshot | null;
  verifiedSignals?: VerifiedExternalSignalRef[];
  nowMs?: number;
  limit?: number;
}): AutoInspectedCoin[] {
  const nowMs = params.nowMs ?? Date.now();
  const limit = Math.max(1, Math.min(30, params.limit ?? 15));
  const minThreshold = Math.max(50, Math.min(95, Number(params.config.minEntryScore ?? 64)));
  const targetProfitPct = params.config.pinnedScalpEnabled
    ? Math.max(0.25, Math.min(20, Number(params.config.pinnedScalpProfitPct ?? 1.2)))
    : Math.max(0.5, Math.min(20, Number(params.config.targetProfitPct ?? 2.0)));
  const feePct = Number.isFinite(params.config.feePct) ? Math.max(0, Number(params.config.feePct)) : 0.1;
  const roundTripFeePct = Number((feePct * 2).toFixed(2));
  const orderSizeUsd =
    Number.isFinite(params.config.orderSizeUsd) && Number(params.config.orderSizeUsd) > 0
      ? Math.max(10, Number(params.config.orderSizeUsd))
      : 100;
  const isAdaptiveTechnical =
    !params.config.pinnedScalpEnabled &&
    params.config.targetMode !== 'percentage' &&
    params.config.useAdaptiveTargets !== false;
  const respectBtcGuard = params.config.respectBtcGuard !== false;
  const earlyMomentumEntryEnabled = params.config.earlyMomentumEntryEnabled !== false;
  const openSymbols = params.openSymbols ?? new Set<string>();
  const verifiedMap = new Map((params.verifiedSignals ?? []).map((v) => [v.symbol.toUpperCase(), v]));

  const ranked = rankSmartAutoScalpCandidates(params.results, {
    feePct,
    minScore: Math.max(50, minThreshold - 15),
    targetProfitPct,
    openSymbols,
    btcRegime: params.btcRegime,
    respectBtcGuard,
    verifiedSignals: params.verifiedSignals,
    prioritizeVerifiedSignals: params.config.prioritizeVerifiedSignals !== false,
    nowMs,
    limit: 36,
  });
  const rankedBySymbol = new Map(ranked.map((c) => [c.symbol, c]));

  const pool = params.results
    .filter(
      (r) =>
        Boolean(r.symbol?.endsWith('USDT')) &&
        !isLeveragedTokenSymbol(r.symbol) &&
        !openSymbols.has(r.symbol) &&
        Number.isFinite(r.price) &&
        r.price > 0 &&
        Number.isFinite(r.quoteVolume) &&
        r.quoteVolume >= 1_000_000
    )
    .sort((a, b) => {
      const av = verifiedMap.has(a.symbol) ? 1 : 0;
      const bv = verifiedMap.has(b.symbol) ? 1 : 0;
      if (av !== bv) return bv - av;
      const ra = rankedBySymbol.get(a.symbol)?.smartScore ?? Math.max(a.totalScore ?? 0, a.scalping?.score ?? 0);
      const rb = rankedBySymbol.get(b.symbol)?.smartScore ?? Math.max(b.totalScore ?? 0, b.scalping?.score ?? 0);
      if (rb !== ra) return rb - ra;
      const af = isFamousVolatileScalpPair(a.symbol) ? 1 : 0;
      const bf = isFamousVolatileScalpPair(b.symbol) ? 1 : 0;
      if (bf !== af) return bf - af;
      return b.quoteVolume - a.quoteVolume;
    })
    .slice(0, Math.max(limit * 2, 36));

  const inspected: AutoInspectedCoin[] = [];
  for (const r of pool) {
    const rankedCand = rankedBySymbol.get(r.symbol);
    const verifiedRef = verifiedMap.get(r.symbol);
    const isFamousPair = isFamousVolatileScalpPair(r.symbol);
    const ticker = params.liveTickers?.get(r.symbol);
    const livePrice = ticker && ticker.lastPrice > 0 ? ticker.lastPrice : r.price;
    const spread = ticker?.spreadPct ?? r.ignition?.spreadPct ?? null;
    const score = Math.round(
      rankedCand?.smartScore ??
        verifiedRef?.score ??
        Math.max(r.totalScore ?? 0, r.scalping?.score ?? 0, r.scalpingExplosion?.score ?? 0)
    );
    const signalOrigin: AutoInspectedCoin['signalOrigin'] =
      rankedCand?.signalOrigin ??
      (verifiedRef?.origin === 'telegram_verified'
        ? 'telegram_verified'
        : verifiedRef?.origin === 'intelligence_center'
          ? 'intelligence_center'
          : 'smart_algorithm');

    const feas = evaluateTargetProfitFeasibility(r, targetProfitPct, feePct);
    const timeframe: Timeframe =
      rankedCand?.timeframe || verifiedRef?.timeframe || r.scalping?.timeframe || '5m';
    const rsi = Number((r.primaryIndicators?.rsi ?? 50).toFixed(1));
    const takerBuyPct = Number((r.ignition?.takerBuyPct ?? 50).toFixed(1));
    const volumeRatio = Number(
      (r.primaryIndicators?.volumeRatio20 ?? r.scalpingExplosion?.volumeSurgeRatio ?? 1).toFixed(2)
    );

    const sniper = evaluateSmartScalpSniperEntry({
      result: r,
      livePrice,
      liveSpreadPct: spread,
      btcRegime: params.btcRegime,
      respectBtcGuard,
      opportunity: rankedCand?.opportunity ?? null,
      targetProfitPct,
      feePct,
      earlyMomentumEntryEnabled,
      isVerifiedSignal: signalOrigin !== 'smart_algorithm',
    });

    const entryAnchorPrice =
      sniper.targetEntryPrice > 0
        ? sniper.targetEntryPrice
        : rankedCand?.entryPrice && rankedCand.entryPrice > 0
          ? rankedCand.entryPrice
          : r.referenceLevels?.entryPrice && r.referenceLevels.entryPrice > 0
            ? r.referenceLevels.entryPrice
            : livePrice;
    const distancePct =
      entryAnchorPrice > 0
        ? Number((((livePrice - entryAnchorPrice) / entryAnchorPrice) * 100).toFixed(2))
        : 0;

    // Collect aligned strategy signals & multi-strategy confluence indicators
    const alignedStrategiesCount = countDistinctAlignedStrategies(r);
    const totalStrategies = r.ignition?.totalStrategies ?? 7;
    const mtfAligned = Boolean(r.mtf?.aligned);
    const macdImproving = Boolean(r.primaryIndicators?.macd?.improving);

    const strategySignalsAr: string[] = [];
    const strategySignalsEn: string[] = [];
    if (signalOrigin === 'telegram_verified') {
      strategySignalsAr.push('تليجرام موثق');
      strategySignalsEn.push('Telegram Verified');
    } else if (signalOrigin === 'intelligence_center') {
      strategySignalsAr.push('مركز الذكاء');
      strategySignalsEn.push('Intel Center');
    }
    if ((r.scalpingExplosion?.score ?? 0) >= 62 || (r.scalping?.score ?? 0) >= 68) {
      strategySignalsAr.push('سكالبينغ سريع');
      strategySignalsEn.push('Scalping Surge');
    }
    if ((r.preExplosion?.preExplosionScore ?? 0) >= 62 || (r.preBreakout?.score ?? 0) >= 62) {
      strategySignalsAr.push('ما قبل الانفجار');
      strategySignalsEn.push('Pre-Explosion');
    }
    if ((r.breakout?.score ?? 0) >= 62 && r.breakout?.phase !== 'false_breakout_risk') {
      strategySignalsAr.push('اختراق مؤكد');
      strategySignalsEn.push('Breakout');
    }
    if ((r.momentum?.score ?? 0) >= 62) {
      strategySignalsAr.push('زخم سيولة');
      strategySignalsEn.push('Momentum');
    }
    if ((r.earlyDetection?.score ?? 0) >= 65 && r.earlyDetection?.classification !== 'Failed Breakout') {
      strategySignalsAr.push('تجميع مبكر');
      strategySignalsEn.push('Early Accum');
    }
    if ((r.explosion?.score ?? 0) >= 62) {
      strategySignalsAr.push('انفجار حجمي');
      strategySignalsEn.push('Vol Explosion');
    }
    if (mtfAligned) {
      strategySignalsAr.push('توافق MTF');
      strategySignalsEn.push('MTF Aligned');
    }
    if (macdImproving) {
      strategySignalsAr.push('MACD صاعد');
      strategySignalsEn.push('MACD Rising');
    }
    if (takerBuyPct >= 55) {
      strategySignalsAr.push(`شراء ${takerBuyPct.toFixed(0)}%`);
      strategySignalsEn.push(`Buy ${takerBuyPct.toFixed(0)}%`);
    }
    if (strategySignalsAr.length === 0) {
      strategySignalsAr.push('رصد عام');
      strategySignalsEn.push('Market Scan');
    }

    // Expected net profit % & $ and exact Auto-Exit TP1 price
    const rawProjectedNetPct = Math.max(0, feas.projectedMovePct - roundTripFeePct);
    const autoGrossPct = feas.feasible
      ? isAdaptiveTechnical
        ? Math.max(
            targetProfitPct + roundTripFeePct,
            Math.min(targetProfitPct * 2.2 + roundTripFeePct, feas.projectedMovePct * 0.72)
          )
        : targetProfitPct + roundTripFeePct
      : Math.max(roundTripFeePct + 0.1, feas.projectedMovePct);
    const expectedNetProfitPct = Number(
      (feas.feasible ? Math.max(0.1, autoGrossPct - roundTripFeePct) : rawProjectedNetPct).toFixed(2)
    );
    const expectedNetProfitUsd = Number(((orderSizeUsd * expectedNetProfitPct) / 100).toFixed(2));
    const exitBasePrice = entryAnchorPrice > 0 && sniper.ready ? livePrice : entryAnchorPrice || livePrice;
    const autoExitTargetPrice = Number((exitBasePrice * (1 + autoGrossPct / 100)).toFixed(8));

    // Composite Importance Score (0..100) weighting strength, multi-strategy alignment, origin, liquidity, and upside
    const originWeight =
      signalOrigin === 'telegram_verified'
        ? 14
        : signalOrigin === 'intelligence_center'
          ? 9
          : 4;
    const liquidityWeight = Math.min(
      10,
      Math.max(0, (Math.log10(Math.max(r.quoteVolume, 1_000_000)) - 6) * 4)
    );
    const alignmentWeight = Math.min(18, alignedStrategiesCount * 3.5);
    const profitRoomWeight = Math.min(7, Math.max(0, feas.projectedMovePct * 1.4));
    const importanceScore = Math.max(
      1,
      Math.min(
        100,
        Math.round(
          score * 0.45 +
            alignmentWeight +
            originWeight +
            liquidityWeight +
            (isFamousPair ? 6 : 0) +
            profitRoomWeight
        )
      )
    );
    const importanceTier: AutoInspectedCoin['importanceTier'] =
      importanceScore >= 82
        ? 'elite'
        : importanceScore >= 70
          ? 'high'
          : importanceScore >= 58
            ? 'standard'
            : 'watch';
    const importanceLabelAr =
      importanceTier === 'elite'
        ? 'أولوية قصوى'
        : importanceTier === 'high'
          ? 'أهمية عالية'
          : importanceTier === 'standard'
            ? 'متابعة قياسية'
            : 'مراقبة أولية';
    const importanceLabelEn =
      importanceTier === 'elite'
        ? 'Elite Priority'
        : importanceTier === 'high'
          ? 'High Priority'
          : importanceTier === 'standard'
            ? 'Standard'
            : 'Watchlist';
    const strengthGrade: AutoInspectedCoin['strengthGrade'] =
      score >= 78 && alignedStrategiesCount >= 3 && feas.feasible
        ? 'A'
        : score >= 65 && feas.feasible
          ? 'B'
          : 'C';

    let verdict: AutoInspectionVerdict = 'waiting_pullback';
    let verdictLabelAr = 'ينتظر السعر';
    let verdictLabelEn = 'Waiting Price';
    let reasonAr = sniper.reasonAr;
    let reasonEn = sniper.reasonEn;

    if (
      respectBtcGuard &&
      params.btcRegime &&
      (params.btcRegime.blockNewAltcoinAlerts || params.btcRegime.regime === 'risk_off') &&
      r.symbol !== 'BTCUSDT'
    ) {
      verdict = 'blocked_btc';
      verdictLabelAr = 'متوقف لحماية BTC';
      verdictLabelEn = 'BTC Guard';
      reasonAr = 'تذبذب البيتكوين أوقف دخول العملات البديلة مؤقتاً';
      reasonEn = 'Paused until BTC Risk-Off clears';
    } else if (!feas.feasible) {
      verdict = 'blocked_room';
      verdictLabelAr = 'المدى أضيق من الهدف';
      verdictLabelEn = 'Low Room';
      reasonAr = `حركة العملة أضيق حالياً من تحقيق ربح +${targetProfitPct}%`;
      reasonEn = feas.reasonEn;
    } else if (score < minThreshold) {
      verdict = 'blocked_score';
      verdictLabelAr = 'التقييم أقل من المطلوب';
      verdictLabelEn = `< ${minThreshold}`;
      reasonAr = `التقييم الحالي ${score} وأدنى حد للدخول هو ${minThreshold}`;
      reasonEn = `Score ${score} below auto threshold (${minThreshold})`;
    } else if (sniper.ready && sniper.snipeState === 'momentum_ignition_entry') {
      verdict = 'momentum_pre_entry';
      verdictLabelAr = 'دخول زخم صاعد';
      verdictLabelEn = 'Momentum Entry';
      reasonAr = `صعود مؤكد قبل الهدف (+${Math.max(0, distancePct).toFixed(2)}% مع شراء ${takerBuyPct.toFixed(0)}%)`;
      reasonEn = sniper.reasonEn;
    } else if (sniper.ready) {
      verdict = 'enter_now';
      verdictLabelAr = 'سيدخل الآن';
      verdictLabelEn = 'Enter Now';
      reasonAr = 'السعر عند نقطة الشراء والسيولة جاهزة للدخول الآلي';
      reasonEn = sniper.reasonEn;
    } else if (sniper.snipeState === 'waiting_buyer_flow') {
      verdict = 'waiting_flow';
      verdictLabelAr = 'ينتظر قوة الشراء';
      verdictLabelEn = 'Need Flow';
      reasonAr = `السعر مناسب لكن ضغط الشراء (${takerBuyPct.toFixed(0)}%) يحتاج تأكيداً`;
    } else if (sniper.snipeState === 'blocked_guard') {
      verdict = 'blocked_guard';
      verdictLabelAr = 'حماية السيولة';
      verdictLabelEn = 'Guard Hold';
    } else {
      verdict = 'waiting_pullback';
      verdictLabelAr = 'ينتظر السعر';
      verdictLabelEn = 'Wait Pullback';
      reasonAr =
        distancePct > 0
          ? `السعر مرتفع (+${distancePct.toFixed(2)}%) وينتظر تراجعاً قرب $${entryAnchorPrice.toFixed(4)}`
          : `ينتظر استقرار السعر قرب نقطة الشراء ($${entryAnchorPrice.toFixed(4)})`;
    }

    inspected.push({
      symbol: r.symbol,
      baseAsset: r.baseAsset,
      timeframe,
      signalOrigin,
      isFamousScalpPair: isFamousPair,
      livePrice,
      entryAnchorPrice,
      autoExitTargetPrice,
      distancePct,
      score,
      minThreshold,
      importanceScore,
      importanceTier,
      importanceLabelAr,
      importanceLabelEn,
      strengthGrade,
      alignedStrategiesCount,
      totalStrategies,
      strategySignalsAr: strategySignalsAr.slice(0, 4),
      strategySignalsEn: strategySignalsEn.slice(0, 4),
      projectedMovePct: feas.projectedMovePct,
      targetProfitPct,
      expectedNetProfitPct,
      expectedNetProfitUsd,
      priceChange24hPct: Number((r.priceChangePercent ?? 0).toFixed(2)),
      quoteVolumeUsd: r.quoteVolume,
      spreadPct: spread,
      mtfAligned,
      macdImproving,
      rsi,
      takerBuyPct,
      volumeRatio,
      verdict,
      verdictLabelAr,
      verdictLabelEn,
      reasonAr,
      reasonEn,
    });
  }

  const verdictOrder: Record<AutoInspectionVerdict, number> = {
    enter_now: 0,
    momentum_pre_entry: 1,
    waiting_flow: 2,
    waiting_pullback: 3,
    blocked_score: 4,
    blocked_room: 5,
    blocked_guard: 6,
    blocked_btc: 7,
  };

  return inspected
    .sort((a, b) => {
      if (verdictOrder[a.verdict] !== verdictOrder[b.verdict]) {
        return verdictOrder[a.verdict] - verdictOrder[b.verdict];
      }
      const impA = a.importanceScore ?? a.score;
      const impB = b.importanceScore ?? b.score;
      if (impB !== impA) {
        return impB - impA;
      }
      if (b.score !== a.score) {
        return b.score - a.score;
      }
      if (Boolean(b.isFamousScalpPair) !== Boolean(a.isFamousScalpPair)) {
        return b.isFamousScalpPair ? 1 : -1;
      }
      return b.projectedMovePct - a.projectedMovePct;
    })
    .slice(0, limit);
}

export interface AnalysisAdvice {
  textAr: string;
  textEn: string;
  tone: 'emerald' | 'amber' | 'sky' | 'rose';
  actionKey: 'enter_now' | 'wait_pullback' | 'better_opportunity' | 'caution';
}

export function evaluateAnalysisAdvice(
  result: { symbol: string; totalScore?: number; reliabilityScore?: number; ignition?: any; primaryIndicators?: any },
  isReady?: boolean
): AnalysisAdvice {
  const score = result.totalScore ?? 60;
  if (isReady || score >= 88 || result.ignition?.stage === 'ignition_entry') {
    return {
      textAr: 'ادخل الآن — فرصة جاهزة ومؤكدة للقنص',
      textEn: 'Enter Now — Sniper Ready',
      tone: 'emerald',
      actionKey: 'enter_now',
    };
  }
  if (result.primaryIndicators?.rsi && result.primaryIndicators.rsi >= 72) {
    return {
      textAr: 'انتظر قليلاً — السعر قرب المقاومة أو التشبع',
      textEn: 'Wait Pullback — Overheated RSI',
      tone: 'amber',
      actionKey: 'wait_pullback',
    };
  }
  if (score < 72) {
    return {
      textAr: 'فرصة أقوى — راقب العملات المتصدرة',
      textEn: 'Better Opportunity — Watch Leaders',
      tone: 'sky',
      actionKey: 'better_opportunity',
    };
  }
  return {
    textAr: 'حذر — بانتظار استقرار السيولة والزخم',
    textEn: 'Caution — Awaiting Confirmation',
    tone: 'rose',
    actionKey: 'caution',
  };
}

export interface PreExecutionLiquidityResult {
  ok: boolean;
  bestBid: number;
  bestAsk: number;
  spreadPct: number;
  estimatedAvgFillPrice: number;
  slippageImpactPct: number;
  availableAskUsdWithinSlip: number;
  askWallPrice: number | null;
  reasonAr: string;
  reasonEn: string;
}

/**
 * Simulates a real Spot market buy of `orderUsd` against live Binance orderbook `asks`
 * and rejects thin/wide-spread books before risking slippage on real capital.
 */
export function evaluatePreExecutionLiquidity(params: {
  bids: Array<[number, number]>;
  asks: Array<[number, number]>;
  orderUsd: number;
  targetProfitPct?: number;
  maxImpactPct?: number;
}): PreExecutionLiquidityResult {
  const { bids, asks, orderUsd } = params;
  const maxImpactPct = params.maxImpactPct ?? 0.18;
  const safeOrderUsd = Math.max(10, Number(orderUsd) || 100);
  const targetProfit = Math.max(0.4, Number(params.targetProfitPct) || 1.2);

  if (!Array.isArray(bids) || bids.length === 0 || !Array.isArray(asks) || asks.length === 0) {
    return {
      ok: false,
      bestBid: 0,
      bestAsk: 0,
      spreadPct: 99,
      estimatedAvgFillPrice: 0,
      slippageImpactPct: 99,
      availableAskUsdWithinSlip: 0,
      askWallPrice: null,
      reasonAr: 'دفتر الأوامر فارغ أو غير متاح مؤقتاً',
      reasonEn: 'Order book unavailable or empty',
    };
  }

  const bestBid = bids[0][0];
  const bestAsk = asks[0][0];
  if (bestBid <= 0 || bestAsk <= 0 || bestAsk < bestBid) {
    return {
      ok: false,
      bestBid,
      bestAsk,
      spreadPct: 99,
      estimatedAvgFillPrice: bestAsk,
      slippageImpactPct: 99,
      availableAskUsdWithinSlip: 0,
      askWallPrice: null,
      reasonAr: 'بيانات أفضل عرض وطلب غير صالحة',
      reasonEn: 'Invalid top-of-book bid/ask levels',
    };
  }

  const spreadPct = Number((((bestAsk - bestBid) / bestBid) * 100).toFixed(4));
  const maxAllowedSpreadPct = Number(Math.min(0.32, Math.max(0.14, targetProfit * 0.25)).toFixed(3));
  if (spreadPct > maxAllowedSpreadPct) {
    return {
      ok: false,
      bestBid,
      bestAsk,
      spreadPct,
      estimatedAvgFillPrice: bestAsk,
      slippageImpactPct: spreadPct,
      availableAskUsdWithinSlip: 0,
      askWallPrice: null,
      reasonAr: `السبريد اللحظي مرتفع (${spreadPct.toFixed(3)}% > ${maxAllowedSpreadPct.toFixed(2)}%) — تم منع الشراء لتفادي انزلاق السعر`,
      reasonEn: `Live spread too wide (${spreadPct.toFixed(3)}% > ${maxAllowedSpreadPct.toFixed(2)}%)`,
    };
  }

  let remainingUsd = safeOrderUsd;
  let totalQty = 0;
  let totalSpentUsd = 0;
  let availableAskUsdWithinSlip = 0;
  let askWallPrice: number | null = null;
  let maxWallUsd = 0;

  const avgLevelUsd =
    asks.slice(0, Math.min(12, asks.length)).reduce((s, [p, q]) => s + p * q, 0) /
    Math.max(1, Math.min(12, asks.length));

  for (const [price, qty] of asks) {
    if (price <= 0 || qty <= 0) continue;
    const levelUsd = price * qty;
    if ((price - bestAsk) / bestAsk <= 0.0035) {
      availableAskUsdWithinSlip += levelUsd;
    }
    const distFromBestPct = ((price - bestAsk) / bestAsk) * 100;
    if (distFromBestPct >= 0.35 && distFromBestPct <= Math.max(3.5, targetProfit * 2)) {
      if (levelUsd > Math.max(avgLevelUsd * 2.4, safeOrderUsd * 2.5) && levelUsd > maxWallUsd) {
        maxWallUsd = levelUsd;
        askWallPrice = price;
      }
    }
    if (remainingUsd > 0) {
      const takeUsd = Math.min(remainingUsd, levelUsd);
      totalQty += takeUsd / price;
      totalSpentUsd += takeUsd;
      remainingUsd -= takeUsd;
    }
  }

  if (remainingUsd > safeOrderUsd * 0.05 || totalQty <= 0) {
    return {
      ok: false,
      bestBid,
      bestAsk,
      spreadPct,
      estimatedAvgFillPrice: bestAsk,
      slippageImpactPct: 99,
      availableAskUsdWithinSlip: Number(availableAskUsdWithinSlip.toFixed(2)),
      askWallPrice,
      reasonAr: `عمق سيولة الطلبات غير كافٍ لتغطية مبلغ $${safeOrderUsd.toFixed(0)}`,
      reasonEn: `Insufficient ask book depth for $${safeOrderUsd.toFixed(0)} buy order`,
    };
  }

  const estimatedAvgFillPrice = totalSpentUsd / totalQty;
  const slippageImpactPct = Number((((estimatedAvgFillPrice - bestAsk) / bestAsk) * 100).toFixed(4));
  if (slippageImpactPct > maxImpactPct) {
    return {
      ok: false,
      bestBid,
      bestAsk,
      spreadPct,
      estimatedAvgFillPrice,
      slippageImpactPct,
      availableAskUsdWithinSlip: Number(availableAskUsdWithinSlip.toFixed(2)),
      askWallPrice,
      reasonAr: `الانزلاق السعري المتوقع في دفتر الأوامر (${slippageImpactPct.toFixed(3)}%) يتجاوز الحد الآمن (${maxImpactPct}%)`,
      reasonEn: `Estimated book slippage (${slippageImpactPct.toFixed(3)}%) exceeds ${maxImpactPct}% cap`,
    };
  }

  return {
    ok: true,
    bestBid,
    bestAsk,
    spreadPct,
    estimatedAvgFillPrice,
    slippageImpactPct,
    availableAskUsdWithinSlip: Number(availableAskUsdWithinSlip.toFixed(2)),
    askWallPrice,
    reasonAr: `دفتر الأوامر عميق وآمن (سبريد ${spreadPct.toFixed(3)}% · انزلاق ${slippageImpactPct.toFixed(3)}%)`,
    reasonEn: `Order book healthy (spread ${spreadPct.toFixed(3)}%, impact ${slippageImpactPct.toFixed(3)}%)`,
  };
}

export interface SmartDcaDecision {
  shouldDca: boolean;
  drawdownPct: number;
  reasonAr: string;
  reasonEn: string;
}

/**
 * Evaluates Smart Conditional Recovery DCA for an open Spot position running without Stop-Loss.
 * Strictly requires significant drawdown AND confirmed buyer absorption / reversal clues.
 */
export function evaluateSmartConditionalDca(params: {
  position: Pick<PaperTradePosition, 'symbol' | 'entryPrice' | 'stopLoss' | 'currentStopLoss' | 'dcaCount'>;
  livePrice: number;
  scanResult?: UnifiedScanResult | null;
  config: Pick<PaperPortfolioConfig, 'smartDcaEnabled' | 'smartDcaTriggerPct' | 'smartDcaMaxAdds' | 'respectBtcGuard'>;
  btcRegime?: BtcRegimeSnapshot | null;
}): SmartDcaDecision {
  const { position, livePrice, scanResult, config, btcRegime } = params;
  if (config.smartDcaEnabled === false) {
    return { shouldDca: false, drawdownPct: 0, reasonAr: 'تعزيز DCA الذكي معطّل', reasonEn: 'Smart DCA disabled' };
  }
  if (position.stopLoss > 0 || position.currentStopLoss > 0) {
    return { shouldDca: false, drawdownPct: 0, reasonAr: 'وقف الخسارة مفعّل على الصفقة', reasonEn: 'Stop-loss is active on position' };
  }
  const maxAdds = Math.max(0, Math.min(3, Number(config.smartDcaMaxAdds ?? 1)));
  if ((position.dcaCount ?? 0) >= maxAdds) {
    return { shouldDca: false, drawdownPct: 0, reasonAr: 'تم بلوغ الحد الأقصى للتعزيز الذكي', reasonEn: 'Max Smart DCA adds reached' };
  }
  if (!Number.isFinite(livePrice) || livePrice <= 0 || position.entryPrice <= 0) {
    return { shouldDca: false, drawdownPct: 0, reasonAr: 'السعر غير متاح', reasonEn: 'Price unavailable' };
  }

  const drawdownPct = Number((((livePrice - position.entryPrice) / position.entryPrice) * 100).toFixed(2));
  const triggerDrop = -Math.max(2.5, Math.min(25, Number(config.smartDcaTriggerPct ?? 5)));
  if (drawdownPct > triggerDrop) {
    return {
      shouldDca: false,
      drawdownPct,
      reasonAr: `التراجع الحالي (${drawdownPct.toFixed(2)}%) لم يبلغ شرط التعزيز (${triggerDrop.toFixed(1)}%)`,
      reasonEn: `Drawdown ${drawdownPct.toFixed(2)}% above trigger ${triggerDrop.toFixed(1)}%`,
    };
  }

  if (
    config.respectBtcGuard !== false &&
    btcRegime &&
    btcRegime.regime === 'risk_off' &&
    position.symbol !== 'BTCUSDT'
  ) {
    return {
      shouldDca: false,
      drawdownPct,
      reasonAr: 'تجميد DCA بسبب حالة BTC Risk-Off',
      reasonEn: 'DCA paused during BTC Risk-Off',
    };
  }

  if (!scanResult) {
    return {
      shouldDca: false,
      drawdownPct,
      reasonAr: 'بانتظار تحليل السيولة قبل التعزيز',
      reasonEn: 'Waiting for scanner reversal confirmation before DCA',
    };
  }

  const trap = evaluateOrderFlowTrapGuard(scanResult);
  if (!trap.ok) {
    return {
      shouldDca: false,
      drawdownPct,
      reasonAr: trap.reasonAr || 'ما زال هناك ضغط تصريف',
      reasonEn: trap.reasonEn || 'Distribution / selling pressure still active',
    };
  }

  const ind = scanResult.primaryIndicators;
  const rsi = ind?.rsi ?? 50;
  const takerBuy = scanResult.ignition?.takerBuyPct ?? 50;
  const volRatio = ind?.volumeRatio20 ?? 1;
  const bullishSweep = scanResult.preExplosion?.liquiditySweep?.sweepType === 'bullish_low_sweep_reclaim';
  const macdImproving = Boolean(ind?.macd?.improving);

  const buyerAbsorptionOk =
    rsi <= 38 ||
    (takerBuy >= 53 && volRatio >= 1.15) ||
    bullishSweep ||
    (rsi <= 44 && macdImproving && takerBuy >= 51);

  if (!buyerAbsorptionOk) {
    return {
      shouldDca: false,
      drawdownPct,
      reasonAr: `تراجع ${drawdownPct.toFixed(2)}% — بانتظار ارتداد شرائي حقيقي قبل التعزيز (RSI ${rsi.toFixed(0)} · شراء ${takerBuy.toFixed(0)}%)`,
      reasonEn: `At ${drawdownPct.toFixed(2)}% drawdown — awaiting buyer absorption reversal confirmation`,
    };
  }

  return {
    shouldDca: true,
    drawdownPct,
    reasonAr: `تفعيل تعزيز ذكي (${drawdownPct.toFixed(2)}%) مع امتصاص شرائي مؤكد (شراء ${takerBuy.toFixed(0)}% · RSI ${rsi.toFixed(0)})`,
    reasonEn: `Smart DCA confirmed at ${drawdownPct.toFixed(2)}% with buyer reversal flow`,
  };
}

/**
 * Builds the transparent "Upcoming Auto-Trades Queue" showing which coins the engine
 * intends to enter next, entry distance, blockers, and expected net profit in USD and %.
 */
export function evaluateQueuedAutoOpportunities(params: {
  results: UnifiedScanResult[];
  liveTickers?: Map<string, { lastPrice: number; updatedAt: number; spreadPct?: number | null }>;
  config: Pick<
    PaperPortfolioConfig,
    | 'autoStrategyMode'
    | 'minEntryScore'
    | 'feePct'
    | 'respectBtcGuard'
    | 'pinnedScalpEnabled'
    | 'pinnedScalpProfitPct'
    | 'targetProfitPct'
    | 'positionSizeUsd'
    | 'maxSingleOrderUsd'
    | 'useAdaptiveTargets'
    | 'targetMode'
    | 'prioritizeVerifiedSignals'
    | 'enforceTargetProfitForSignals'
  >;
  openSymbols?: Set<string>;
  btcRegime?: BtcRegimeSnapshot | null;
  verifiedSignals?: VerifiedExternalSignalRef[];
  limit?: number;
  nowMs?: number;
}): QueuedAutoOpportunity[] {
  const { results, liveTickers, config, btcRegime } = params;
  const openSymbols = params.openSymbols ?? new Set<string>();
  const nowMs = params.nowMs ?? Date.now();
  const limit = params.limit ?? 5;
  const feePct = Number.isFinite(config.feePct) ? Math.max(0, Number(config.feePct)) : 0.1;
  const roundTripFeePct = Number((feePct * 2).toFixed(2));
  const orderUsd = Number(
    Math.max(10, Math.min(config.positionSizeUsd ?? 100, config.maxSingleOrderUsd ?? 250)).toFixed(2)
  );
  const desiredPct = config.pinnedScalpEnabled
    ? Math.max(0.25, Math.min(20, Number(config.pinnedScalpProfitPct) || 1.2))
    : Math.max(0.5, Math.min(20, Number(config.targetProfitPct) || 2.0));

  if (!Array.isArray(results) || results.length === 0) {
    return [];
  }
  const minScore = typeof config.minEntryScore === 'number' && Number.isFinite(config.minEntryScore) ? config.minEntryScore : 72;
  const respectBtcGuard = config.respectBtcGuard !== false;

  const ranked = rankSmartAutoScalpCandidates(results, {
    feePct,
    minScore,
    targetProfitPct: desiredPct,
    openSymbols,
    btcRegime,
    respectBtcGuard,
    verifiedSignals: params.verifiedSignals,
    prioritizeVerifiedSignals: config.prioritizeVerifiedSignals,
    nowMs,
    limit: 14,
  });

  const queue: QueuedAutoOpportunity[] = [];
  for (const cand of ranked) {
    if (openSymbols.has(cand.symbol)) continue;
    const ticker = liveTickers?.get(cand.symbol);
    const livePrice = ticker && ticker.lastPrice > 0 ? ticker.lastPrice : cand.price;
    const sniper = evaluateSmartScalpSniperEntry({
      result: cand.scanResult,
      livePrice,
      liveSpreadPct: ticker?.spreadPct ?? cand.scanResult.ignition?.spreadPct ?? null,
      btcRegime,
      respectBtcGuard,
      opportunity: cand.opportunity,
      targetProfitPct: desiredPct,
      feePct,
    });

    const entryAnchor = sniper.targetEntryPrice > 0 ? sniper.targetEntryPrice : cand.entryPrice || livePrice;
    const strictConfiguredTarget =
      config.enforceTargetProfitForSignals === true ||
      config.targetMode === 'percentage' ||
      Boolean(config.pinnedScalpEnabled) ||
      (cand.signalOrigin !== 'smart_algorithm' && config.enforceTargetProfitForSignals !== false);
    const useTechnicalRoom =
      !strictConfiguredTarget &&
      !config.pinnedScalpEnabled &&
      config.useAdaptiveTargets !== false &&
      config.targetMode !== 'percentage' &&
      (cand.opportunity?.expectedTp1Pct ?? 0) > desiredPct;
    const grossPct = Number(
      (useTechnicalRoom
        ? Math.min(desiredPct * 2.2, cand.opportunity!.expectedTp1Pct)
        : config.targetMode === 'percentage' || strictConfiguredTarget
          ? desiredPct + roundTripFeePct
          : desiredPct
      ).toFixed(2)
    );
    const netPct = Number(Math.max(0.1, grossPct - roundTripFeePct).toFixed(2));
    const expectedNetUsd = Number(((orderUsd * netPct) / 100).toFixed(2));
    const targetExitPrice = Number((livePrice * (1 + grossPct / 100)).toFixed(8));

    queue.push({
      symbol: cand.symbol,
      baseAsset: cand.baseAsset,
      timeframe: cand.timeframe,
      strategyLabelAr: cand.strategyLabelAr,
      strategyLabelEn: cand.strategyLabelEn,
      signalOrigin: cand.signalOrigin,
      compositeScore: cand.smartScore,
      pillarsPassed: cand.pillarsPassed,
      pillarsTotal: cand.pillarsTotal,
      livePrice,
      entryPrice: entryAnchor,
      distancePct: sniper.distancePct,
      targetExitPrice,
      expectedGrossPct: grossPct,
      expectedNetPct: netPct,
      expectedNetUsd,
      orderUsd,
      readyToEnter: sniper.ready && cand.smartScore >= minScore,
      blockerAr:
        cand.smartScore < minScore
          ? `التقييم ${cand.smartScore} أقل من العتبة (${minScore})`
          : sniper.reasonAr,
      blockerEn:
        cand.smartScore < minScore
          ? `Score ${cand.smartScore} below threshold (${minScore})`
          : sniper.reasonEn,
    });
    if (queue.length >= limit) break;
  }

  return queue;
}

/**
 * Extracts a transparent, compact side-watchlist of the strongest coins currently
 * scanned by the engine — showing why each coin is ready, waiting for pullback,
 * paused by BTC Risk-Off, or filtered by order-flow traps.
 */
export function extractMonitoredAutoWatchlist(params: {
  results: UnifiedScanResult[];
  liveTickers?: Map<string, { lastPrice: number; updatedAt: number; spreadPct?: number | null }>;
  config: Pick<
    PaperPortfolioConfig,
    | 'minEntryScore'
    | 'feePct'
    | 'respectBtcGuard'
    | 'pinnedScalpEnabled'
    | 'pinnedScalpProfitPct'
    | 'targetProfitPct'
  >;
  openSymbols?: Set<string>;
  btcRegime?: Pick<BtcRegimeSnapshot, 'regime' | 'blockNewAltcoinAlerts'> | null;
  limit?: number;
}): MonitoredAutoCoin[] {
  const { results, liveTickers, config, btcRegime } = params;
  const limit = params.limit ?? 10;
  if (!Array.isArray(results) || results.length === 0) {
    return [];
  }

  const openSymbols = params.openSymbols ?? new Set<string>();
  const minScore =
    typeof config.minEntryScore === 'number' && Number.isFinite(config.minEntryScore)
      ? config.minEntryScore
      : 72;
  const feePct = Number.isFinite(config.feePct) ? Math.max(0, Number(config.feePct)) : 0.1;
  const desiredPct = config.pinnedScalpEnabled
    ? Math.max(0.35, Number(config.pinnedScalpProfitPct) || 1.2)
    : Math.max(0.5, Number(config.targetProfitPct) || 2.0);
  const respectBtcGuard = config.respectBtcGuard !== false;
  const btcAltBlocked =
    respectBtcGuard &&
    Boolean(btcRegime && (btcRegime.blockNewAltcoinAlerts || btcRegime.regime === 'risk_off'));

  const sorted = [...results]
    .filter(
      (r) =>
        r &&
        r.symbol?.endsWith('USDT') &&
        !isLeveragedTokenSymbol(r.symbol) &&
        !openSymbols.has(r.symbol) &&
        Number.isFinite(r.price) &&
        r.price > 0 &&
        Number.isFinite(r.quoteVolume) &&
        r.quoteVolume >= 1_000_000
    )
    .sort((a, b) => {
      const scoreA = Math.max(a.totalScore ?? 0, a.scalping?.score ?? 0, a.preExplosion?.preExplosionScore ?? 0);
      const scoreB = Math.max(b.totalScore ?? 0, b.scalping?.score ?? 0, b.preExplosion?.preExplosionScore ?? 0);
      return scoreB - scoreA || (b.reliabilityScore ?? 0) - (a.reliabilityScore ?? 0) || b.quoteVolume - a.quoteVolume;
    })
    .slice(0, Math.max(limit * 2, 16));

  const out: MonitoredAutoCoin[] = [];
  for (const r of sorted) {
    const ticker = liveTickers?.get(r.symbol);
    const livePrice = ticker && ticker.lastPrice > 0 ? ticker.lastPrice : r.price;
    const score = Math.round(
      Math.max(
        r.totalScore ?? 0,
        r.scalping?.score ?? 0,
        r.scalpingExplosion?.score ?? 0,
        r.preExplosion?.preExplosionScore ?? 0
      )
    );
    const reliabilityScore = Math.round(r.reliabilityScore ?? r.totalScore ?? 0);
    const timeframe: Timeframe =
      r.scalping?.timeframe || r.scalpingExplosion?.timeframe || r.breakout?.timeframe || '5m';
    const entryPrice =
      r.referenceLevels?.entryPrice && r.referenceLevels.entryPrice > 0
        ? r.referenceLevels.entryPrice
        : livePrice;

    const trapCheck = evaluateOrderFlowTrapGuard(r);
    const timingCheck = evaluateEntryTimingPullback(r);
    const feas = evaluateTargetProfitFeasibility(r, desiredPct, feePct);

    let state: MonitoredAutoCoin['state'] = 'below_score';
    let statusLabelAr = 'مراقبة';
    let statusLabelEn = 'Watching';
    let reasonAr = `التقييم ${score}/${minScore}`;
    let reasonEn = `Score ${score}/${minScore}`;

    if (btcAltBlocked && r.symbol !== 'BTCUSDT') {
      state = 'btc_guard';
      statusLabelAr = 'درع BTC';
      statusLabelEn = 'BTC Guard';
      reasonAr = 'محجوبة مؤقتاً بسبب هبوط BTC (Risk-Off)';
      reasonEn = 'Paused by BTC Risk-Off guard';
    } else if (!trapCheck.ok) {
      state = 'orderflow_guard';
      statusLabelAr = 'ضغط بيع';
      statusLabelEn = 'Order Flow';
      reasonAr = trapCheck.reasonAr || 'تحذير تدفق أوامر / مصيدة سيولة';
      reasonEn = trapCheck.reasonEn || 'Order-flow ask pressure';
    } else if (!timingCheck.ok) {
      state = 'waiting_pullback';
      statusLabelAr = 'انتظار تصحيح';
      statusLabelEn = 'Pullback';
      reasonAr = timingCheck.reasonAr || 'بانتظار تهدئة السعر للقنص';
      reasonEn = timingCheck.reasonEn || 'Waiting for pullback';
    } else if (score < minScore) {
      state = 'below_score';
      statusLabelAr = `دون ${minScore}`;
      statusLabelEn = `< ${minScore}`;
      reasonAr = `التقييم ${score} دون عتبة الدخول (${minScore})`;
      reasonEn = `Score ${score} below threshold (${minScore})`;
    } else if (!feas.feasible) {
      state = 'below_score';
      statusLabelAr = 'مدى ضيق';
      statusLabelEn = 'Low Room';
      reasonAr = feas.reasonAr;
      reasonEn = feas.reasonEn;
    } else {
      state = 'ready';
      statusLabelAr = 'مرشحة قوية';
      statusLabelEn = 'Strong Fit';
      reasonAr = 'مؤهلة للمراقبة والدخول عند منطقة القنص';
      reasonEn = 'Qualified for sniper entry watch';
    }

    out.push({
      symbol: r.symbol,
      baseAsset: r.baseAsset,
      timeframe,
      price: livePrice,
      priceChangePercent: Number((r.priceChangePercent ?? 0).toFixed(2)),
      score,
      reliabilityScore,
      quoteVolume: r.quoteVolume,
      state,
      statusLabelAr,
      statusLabelEn,
      reasonAr,
      reasonEn,
      expectedNetPct: desiredPct,
      entryPrice,
    });
    if (out.length >= limit) break;
  }

  return out;
}

/**
 * Enforces the user's configured profit percentage strictly for Telegram, Intelligence Center,
 * and Auto-Scalp signals when enforceTargetProfitForSignals or percentage mode is enabled.
 */
export function computeConfiguredSignalExitLevels(
  execEntryPrice: number,
  opp: Pick<PaperStrategyOpportunity, 'riskPct' | 'expectedTp1Pct' | 'expectedTp3Pct'> | null,
  config: Pick<
    PaperPortfolioConfig,
    | 'stopLossPct'
    | 'targetProfitPct'
    | 'pinnedScalpEnabled'
    | 'pinnedScalpProfitPct'
    | 'useAdaptiveTargets'
    | 'stopLossEnabled'
    | 'targetMode'
    | 'enforceTargetProfitForSignals'
  >,
  options?: {
    feePct?: number;
    askWallPrice?: number | null;
    isVerifiedSignal?: boolean;
    forceDisableStopLoss?: boolean;
  }
): {
  stopLoss: number;
  tp1: number;
  tp2: number;
  tp3: number;
  adaptiveApplied: boolean;
  wallAdjusted?: boolean;
  targetPctUsed: number;
} {
  const configuredPct = config.pinnedScalpEnabled
    ? Math.max(0.25, Math.min(20, Number(config.pinnedScalpProfitPct) || 1.2))
    : Math.max(0.5, Math.min(20, Number(config.targetProfitPct) || 2.0));
  const strictSignalEnforcement =
    Boolean(config.pinnedScalpEnabled) ||
    config.targetMode === 'percentage' ||
    config.enforceTargetProfitForSignals === true ||
    (Boolean(options?.isVerifiedSignal) && config.enforceTargetProfitForSignals !== false);
  const allowStopLoss = !options?.forceDisableStopLoss && config.stopLossEnabled === true;

  if (strictSignalEnforcement) {
    const fixed = computePinnedScalpExitLevels(
      execEntryPrice,
      configuredPct,
      config.stopLossPct,
      allowStopLoss,
      {
        feePct: options?.feePct,
        targetMode: 'percentage',
        askWallPrice: null,
      }
    );
    return {
      ...fixed,
      adaptiveApplied: false,
      targetPctUsed: configuredPct,
    };
  }

  const adaptive = computeAdaptiveSpotExitLevels(
    execEntryPrice,
    opp,
    { ...config, stopLossEnabled: allowStopLoss },
    {
      feePct: options?.feePct,
      askWallPrice: options?.askWallPrice,
    }
  );
  return {
    ...adaptive,
    targetPctUsed: configuredPct,
  };
}

/**
 * Dynamically scales Spot order size within [10, maxSingleOrderUsd] and free USDT balance
 * based on signal confluence quality and ATR volatility when dynamicSizingEnabled is ON.
 */
export function computeDynamicOrderSizeUsd(params: {
  baseOrderUsd: number;
  maxSingleOrderUsd?: number;
  availableBalanceUsd?: number | null;
  dynamicSizingEnabled?: boolean;
  score: number;
  atrPct?: number | null;
  isVerifiedSignal?: boolean;
}): {
  orderUsd: number;
  multiplier: number;
  reasonAr: string;
  reasonEn: string;
} {
  const maxCap = Math.max(10, Number(params.maxSingleOrderUsd) || 250);
  const availCap =
    params.availableBalanceUsd !== null &&
    params.availableBalanceUsd !== undefined &&
    Number.isFinite(params.availableBalanceUsd)
      ? Math.max(0, params.availableBalanceUsd)
      : maxCap;
  const hardCeiling = Math.min(maxCap, availCap);
  const baseUsd = Math.max(10, Math.min(maxCap, Number(params.baseOrderUsd) || 100));

  if (!params.dynamicSizingEnabled) {
    const fixed = Number(Math.min(baseUsd, hardCeiling).toFixed(2));
    return {
      orderUsd: fixed,
      multiplier: 1,
      reasonAr: `حجم ثابت ($${fixed.toFixed(0)})`,
      reasonEn: `Fixed size ($${fixed.toFixed(0)})`,
    };
  }

  const atr = Number(params.atrPct ?? 1.0);
  const score = Number(params.score) || 72;
  let multiplier = 1.0;

  if ((score >= 86 || params.isVerifiedSignal) && atr >= 0.45 && atr <= 2.0) {
    multiplier = 1.25;
  } else if (score >= 80 && atr >= 0.35 && atr <= 2.4) {
    multiplier = 1.1;
  } else if (atr > 2.8 || score < 72) {
    multiplier = 0.75;
  }

  const scaled = Math.max(10, Math.min(hardCeiling, baseUsd * multiplier));
  const finalUsd = Number(scaled.toFixed(2));
  return {
    orderUsd: finalUsd,
    multiplier,
    reasonAr:
      multiplier > 1
        ? `تعزيز حجم ذكي (${multiplier}× → $${finalUsd.toFixed(0)}) لقوة الإشارة واستقرار التذبذب`
        : multiplier < 1
          ? `تخفيف حجم وقائي (${multiplier}× → $${finalUsd.toFixed(0)}) لارتفاع التذبذب`
          : `حجم متوازن ($${finalUsd.toFixed(0)})`,
    reasonEn:
      multiplier > 1
        ? `Scaled up (${multiplier}x → $${finalUsd.toFixed(0)}) for high confidence`
        : multiplier < 1
          ? `Scaled down (${multiplier}x → $${finalUsd.toFixed(0)}) for volatility guard`
          : `Standard dynamic size ($${finalUsd.toFixed(0)})`,
  };
}

export interface LiveProtectionGuardStatus {
  allowed: boolean;
  blockReason: 'none' | 'daily_loss_limit' | 'daily_profit_locked' | 'consecutive_loss_cooldown';
  dailyNetProfitUsd: number;
  dailyLossUsd: number;
  dailyProfitTargetUsd: number;
  dailyLossLimitUsd: number;
  consecutiveLosses: number;
  maxConsecutiveLosses: number;
  cooldownRemainingMs: number;
  reasonAr: string;
  reasonEn: string;
}

/**
 * Evaluates live capital protection shields across closed trades for today (UTC):
 * 1. Daily Loss Limit
 * 2. Daily Profit Target Lock (locks auto-entries once daily net profit goal is hit)
 * 3. Consecutive Loss Guard / Anti-Tilt Cooldown
 */
export function evaluateLiveProtectionGuards(
  portfolio: Pick<PaperPortfolioState, 'config' | 'positions'>,
  nowMs = Date.now()
): LiveProtectionGuardStatus {
  const isLive = portfolio.config.executionMode === 'live_binance';
  const dailyLossLimitUsd = Math.max(5, Number(portfolio.config.dailyLossLimitUsd ?? 50));
  const dailyProfitTargetUsd = Math.max(0, Number(portfolio.config.dailyProfitTargetUsd ?? 0));
  const maxConsecutiveLosses = Math.max(0, Math.round(Number(portfolio.config.maxConsecutiveLosses ?? 2)));
  const cooldownMs = Math.max(5, Number(portfolio.config.lossCooldownMinutes ?? 15)) * 60_000;

  const startOfUtcDay = new Date(nowMs);
  startOfUtcDay.setUTCHours(0, 0, 0, 0);
  const dayStart = startOfUtcDay.getTime();

  const relevantClosed = portfolio.positions
    .filter((p) => {
      const closed = p.status !== 'open' && p.status !== 'tp1_partial' && p.status !== 'tp2_partial';
      if (!closed) return false;
      if (isLive && p.executionMode !== 'live_binance') return false;
      return true;
    })
    .sort((a, b) => (b.closedAt || b.updatedAt || 0) - (a.closedAt || a.updatedAt || 0));

  const relevantOpen = portfolio.positions.filter((p) => {
    const open = p.status === 'open' || p.status === 'tp1_partial' || p.status === 'tp2_partial';
    if (!open) return false;
    if (isLive && p.executionMode !== 'live_binance') return false;
    return true;
  });

  let dailyNetProfitUsd = 0;
  let dailyLossUsd = 0;
  for (const pos of relevantClosed) {
    const ts = pos.closedAt || pos.updatedAt || 0;
    if (ts >= dayStart) {
      dailyNetProfitUsd += pos.netPnlUsd || 0;
      if ((pos.netPnlUsd || 0) < 0) {
        dailyLossUsd += Math.abs(pos.netPnlUsd);
      }
    }
  }
  for (const pos of relevantOpen) {
    const openLoss = Number(pos.unrealizedPnlUsd ?? 0);
    if (Number.isFinite(openLoss) && openLoss < 0) {
      dailyLossUsd += Math.abs(openLoss);
      dailyNetProfitUsd += openLoss;
    }
  }
  dailyNetProfitUsd = Number(dailyNetProfitUsd.toFixed(2));
  dailyLossUsd = Number(dailyLossUsd.toFixed(2));

  let consecutiveLosses = 0;
  for (const pos of relevantClosed) {
    if ((pos.netPnlUsd || 0) < 0) consecutiveLosses++;
    else break;
  }

  if (dailyLossUsd >= dailyLossLimitUsd) {
    return {
      allowed: false,
      blockReason: 'daily_loss_limit',
      dailyNetProfitUsd,
      dailyLossUsd,
      dailyProfitTargetUsd,
      dailyLossLimitUsd,
      consecutiveLosses,
      maxConsecutiveLosses,
      cooldownRemainingMs: 0,
      reasonAr: `تم إيقاف التشغيل التلقائي لبلوغ حد الخسارة اليومي ($${dailyLossUsd.toFixed(2)} / $${dailyLossLimitUsd.toFixed(0)})`,
      reasonEn: `Paused: daily loss limit reached ($${dailyLossUsd.toFixed(2)} / $${dailyLossLimitUsd.toFixed(0)})`,
    };
  }

  if (dailyProfitTargetUsd > 0 && dailyNetProfitUsd >= dailyProfitTargetUsd) {
    return {
      allowed: false,
      blockReason: 'daily_profit_locked',
      dailyNetProfitUsd,
      dailyLossUsd,
      dailyProfitTargetUsd,
      dailyLossLimitUsd,
      consecutiveLosses,
      maxConsecutiveLosses,
      cooldownRemainingMs: 0,
      reasonAr: `تم تأمين هدف الربح اليومي بنجاح (+$${dailyNetProfitUsd.toFixed(2)} / +$${dailyProfitTargetUsd.toFixed(0)}) — تجميد الدخول لحفظ الأرباح`,
      reasonEn: `Daily profit target locked (+$${dailyNetProfitUsd.toFixed(2)} / +$${dailyProfitTargetUsd.toFixed(0)})`,
    };
  }

  if (maxConsecutiveLosses > 0 && consecutiveLosses >= maxConsecutiveLosses && relevantClosed[0]) {
    const lastLossAt = relevantClosed[0].closedAt || relevantClosed[0].updatedAt || 0;
    const elapsed = Math.max(0, nowMs - lastLossAt);
    if (elapsed < cooldownMs) {
      const remainingMs = cooldownMs - elapsed;
      const mins = Math.max(1, Math.ceil(remainingMs / 60_000));
      return {
        allowed: false,
        blockReason: 'consecutive_loss_cooldown',
        dailyNetProfitUsd,
        dailyLossUsd,
        dailyProfitTargetUsd,
        dailyLossLimitUsd,
        consecutiveLosses,
        maxConsecutiveLosses,
        cooldownRemainingMs: remainingMs,
        reasonAr: `تفعيل حارس الخسائر المتتالية (${consecutiveLosses}/${maxConsecutiveLosses}) — استراحة وقائية متبقية ${mins} دقيقة`,
        reasonEn: `Consecutive loss guard (${consecutiveLosses}/${maxConsecutiveLosses}) — cooling down for ${mins}m`,
      };
    }
  }

  return {
    allowed: true,
    blockReason: 'none',
    dailyNetProfitUsd,
    dailyLossUsd,
    dailyProfitTargetUsd,
    dailyLossLimitUsd,
    consecutiveLosses,
    maxConsecutiveLosses,
    cooldownRemainingMs: 0,
    reasonAr: 'كافة دروع حماية رأس المال سليمة',
    reasonEn: 'All capital protection guards clear',
  };
}

export interface StagnantPositionDecision {
  shouldExit: boolean;
  heldMinutes: number;
  currentNetPct: number;
  reasonAr: string;
  reasonEn: string;
}

/**
 * Detects stagnant/flat capital tied up past `stagnantExitMinutes` so the live auto-bot
 * can rotate into stronger high-momentum opportunities cleanly.
 */
export function evaluateStagnantPositionExit(params: {
  position: Pick<PaperTradePosition, 'symbol' | 'entryPrice' | 'openedAt' | 'tp1' | 'dcaCount'>;
  livePrice: number;
  stagnantExitMinutes?: number;
  feePct?: number;
  hasStrongerReadyCandidate: boolean;
  nowMs?: number;
}): StagnantPositionDecision {
  const maxMins = Math.max(0, Number(params.stagnantExitMinutes ?? 0));
  const nowMs = params.nowMs ?? Date.now();
  const heldMinutes = Number(((nowMs - params.position.openedAt) / 60_000).toFixed(1));
  const feePct = Number.isFinite(params.feePct) ? Math.max(0, Number(params.feePct)) : 0.1;
  const grossPct =
    params.position.entryPrice > 0
      ? ((params.livePrice - params.position.entryPrice) / params.position.entryPrice) * 100
      : 0;
  const currentNetPct = Number((grossPct - feePct * 2).toFixed(2));

  if (maxMins <= 0 || heldMinutes < maxMins) {
    return {
      shouldExit: false,
      heldMinutes,
      currentNetPct,
      reasonAr: 'الصفقة ضمن الإطار الزمني الطبيعي',
      reasonEn: 'Position within normal hold duration',
    };
  }

  if (!params.hasStrongerReadyCandidate) {
    return {
      shouldExit: false,
      heldMinutes,
      currentNetPct,
      reasonAr: 'لا توجد فرصة أقوى جاهزة للتدوير حالياً',
      reasonEn: 'No stronger ready setup queued for rotation',
    };
  }

  // Exit stagnant near-flat trades (-0.75% .. +0.45%) to avoid selling deep dips prematurely or cutting near-TP wins
  const inStagnantBand = currentNetPct >= -0.75 && currentNetPct <= 0.45;
  if (!inStagnantBand) {
    return {
      shouldExit: false,
      heldMinutes,
      currentNetPct,
      reasonAr: 'العائد خارج نطاق التجميد الزمني',
      reasonEn: 'PnL outside stagnant exit band',
    };
  }

  return {
    shouldExit: true,
    heldMinutes,
    currentNetPct,
    reasonAr: `تدوير رأس المال الراكد على ${params.position.symbol} (${heldMinutes.toFixed(0)} دقيقة · ${currentNetPct >= 0 ? '+' : ''}${currentNetPct}%) لفرصة أقوى جاهزة`,
    reasonEn: `Rotating stagnant ${params.position.symbol} (${heldMinutes.toFixed(0)}m, ${currentNetPct}%) into stronger setup`,
  };
}






