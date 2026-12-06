import { runBacktest } from './backtest.ts';
import { wilsonConfidenceInterval } from './calibration.ts';
import { DEFAULT_PRE_EXPLOSION_WEIGHTS } from './defaultSettings.ts';
import { compareSignalsDescending, getSetupGlowTier } from './scoring.ts';
import type {
  AdaptiveAuditEntry,
  AdaptiveIntelligenceState,
  AdaptiveLessonItem,
  AdaptivePolicyAdjustment,
  BacktestStrategyId,
  BacktestSummary,
  BtcRegimeSnapshot,
  Candle,
  EarlyOpportunityCandidate,
  ExplosionConfig,
  PaperTradePosition,
  PreExplosionWeights,
  QuantEntryPlan,
  QuantFailurePattern,
  QuantFiveQuestionsAnswer,
  QuantLedgerEntry,
  QuantPerformanceLedger,
  QuantStrategyArchetypeId,
  QuantStrategyMetrics,
  QuantStrategyPlaybook,
  StrategyLabExperiment,
  StrategyLabMetricSnapshot,
  Timeframe,
  TrackedSignalRecord,
  UnifiedScanResult,
} from './types.ts';
import {
  estimatePumpRemainingWindow,
  getCandleRemainingInfo,
} from '../utils/format.ts';

export const STRATEGY_META_MAP: Record<
  string,
  { labelAr: string; labelEn: string }
> = {
  scalpingExplosion: {
    labelAr: 'سكالبينغ قيد الانفجار',
    labelEn: 'Scalping Explosion',
  },
  scalping: {
    labelAr: 'سكالبينغ سريع',
    labelEn: 'Quick Scalping',
  },
  preBreakout: {
    labelAr: 'ما قبل الاختراق والانفجار',
    labelEn: 'Pre-Breakout Coil',
  },
  earlyDetection: {
    labelAr: 'الكشف المبكر المتقدم',
    labelEn: 'Early Detection',
  },
  explosion: {
    labelAr: 'ارتداد التشبع والانفجار',
    labelEn: 'Rebound / Explosion',
  },
  momentum: {
    labelAr: 'زخم الاختراق والسيولة',
    labelEn: 'Momentum Flow',
  },
  breakout: {
    labelAr: 'اختراق المقاومات',
    labelEn: 'Breakout Engine',
  },
  mtf: {
    labelAr: 'توافق الأطر المتعددة',
    labelEn: 'MTF Alignment',
  },
  preExplosion: {
    labelAr: 'رادار ما قبل الانفجار المؤسسي',
    labelEn: 'Pre-Explosion Radar',
  },
  trendPullbackScalper: {
    labelAr: 'سكالبينغ التراجع مع الاتجاه',
    labelEn: 'Trend Pullback Scalper',
  },
};

export function inferStrategyKeyFromStage(stageText: string | undefined): string {
  const s = (stageText || '').toLowerCase();
  if (s.includes('trend_pullback') || s.includes('trendpullback')) {
    return 'trendPullbackScalper';
  }
  if (s.includes('pre_explosion') || s.includes('pre-explosion') || s.includes('preexplosion')) {
    return 'preBreakout';
  }
  if (s.includes('prebreakout') || s.includes('pre-breakout') || s.includes('prepump')) {
    return 'preBreakout';
  }
  if (s.includes('scalpingexplosion') || s.includes('exploding') || s.includes('ignition')) {
    return 'scalpingExplosion';
  }
  if (s.includes('scalp')) return 'scalping';
  if (s.includes('early')) return 'earlyDetection';
  if (s.includes('rebound') || s.includes('explosion')) return 'explosion';
  if (s.includes('breakout')) return 'breakout';
  if (s.includes('momentum')) return 'momentum';
  if (s.includes('mtf')) return 'mtf';
  return 'scalpingExplosion';
}

function getStrategyLabel(key: string): { labelAr: string; labelEn: string } {
  return (
    STRATEGY_META_MAP[key] || {
      labelAr: 'توافق الاستراتيجيات الموحد',
      labelEn: 'Unified Confluence',
    }
  );
}

function classifyFailureReason(params: {
  pnlPct: number;
  score: number;
  holdDurationMs: number;
}): { ar: string; en: string; key: string } {
  if (params.holdDurationMs > 0 && params.holdDurationMs < 20 * 60_000) {
    return {
      key: 'fast_whipsaw_sl',
      ar: 'ضرب سريع للوقف (دخول قبل ثبات الإغلاق أو تقلب لحظي)',
      en: 'Fast whipsaw stop (entered before candle stabilization)',
    };
  }
  if (params.score < 72) {
    return {
      key: 'low_confluence_score',
      ar: 'دخول بدرجة توافق منخفضة (<72) دون تأكيد كافٍ',
      en: 'Sub-threshold confluence (<72) lacking confirmation',
    };
  }
  if (params.pnlPct <= -3.0) {
    return {
      key: 'wide_stop_or_trend_reversal',
      ar: 'انعكاس اتجاه واسع بعد فقدان دعم الزخم',
      en: 'Trend reversal following momentum support loss',
    };
  }
  return {
    key: 'resistance_rejection',
    ar: 'رفض عند مقاومة قريبة قبل بلوغ الهدف الأول',
    en: 'Overhead resistance rejection prior to TP1',
  };
}

/**
 * Phase 1: Performance Intelligence
 * Builds a unified cross-strategy performance ledger combining tracked signals
 * and real/paper spot executions without altering any underlying state stores.
 */
export function buildUnifiedPerformanceLedger(params: {
  trackedSignals: TrackedSignalRecord[];
  paperPositions: PaperTradePosition[];
  nowMs?: number;
}): QuantPerformanceLedger {
  const nowMs = params.nowMs ?? Date.now();
  const entries: QuantLedgerEntry[] = [];

  for (const sig of params.trackedSignals) {
    const label = getStrategyLabel(sig.strategy);
    const isWin =
      Boolean(sig.tp1HitAt) ||
      sig.status === 'tp1_hit' ||
      sig.status === 'tp2_hit' ||
      sig.status === 'tp3_hit';
    const isLoss = sig.status === 'sl_hit';
    const status: QuantLedgerEntry['status'] = isWin
      ? 'win'
      : isLoss
        ? 'loss'
        : 'active';

    // Realized or peak conservative PnL estimate for tracked signals
    let pnlPct = sig.currentPnlPct;
    if (sig.status === 'tp3_hit' && sig.entryPrice > 0) {
      pnlPct = Number((((sig.tp3 - sig.entryPrice) / sig.entryPrice) * 100).toFixed(2));
    } else if (sig.status === 'tp2_hit' && sig.entryPrice > 0) {
      pnlPct = Number((((sig.tp2 - sig.entryPrice) / sig.entryPrice) * 100).toFixed(2));
    } else if (sig.status === 'tp1_hit' && sig.entryPrice > 0) {
      pnlPct = Number((((sig.tp1 - sig.entryPrice) / sig.entryPrice) * 100).toFixed(2));
    } else if (sig.status === 'sl_hit' && sig.entryPrice > 0 && sig.stopLoss > 0) {
      pnlPct = Number((((sig.stopLoss - sig.entryPrice) / sig.entryPrice) * 100).toFixed(2));
    }

    const endMs = sig.closedAt ?? sig.updatedAt ?? nowMs;
    const holdDurationMs = Math.max(0, endMs - sig.createdAt);
    const failure =
      status === 'loss'
        ? classifyFailureReason({
            pnlPct,
            score: sig.score,
            holdDurationMs,
          })
        : undefined;

    entries.push({
      id: `sig-${sig.id}`,
      symbol: sig.symbol,
      strategyKey: sig.strategy,
      strategyLabelAr: label.labelAr,
      strategyLabelEn: label.labelEn,
      source: 'tracked_signal',
      timeframe: sig.timeframe,
      status,
      pnlPct,
      maxGainPct: sig.maxGainPct,
      scoreAtEntry: sig.score,
      reliabilityAtEntry: sig.reliabilityScore,
      entryPrice: sig.entryPrice,
      stopLoss: sig.stopLoss,
      tp1: sig.tp1,
      holdDurationMs,
      failureReasonAr: failure?.ar,
      failureReasonEn: failure?.en,
      createdAt: sig.createdAt,
      closedAt: sig.closedAt,
    });
  }

  for (const pos of params.paperPositions) {
    const strategyKey = inferStrategyKeyFromStage(pos.stageAtEntry);
    const label = getStrategyLabel(strategyKey);
    const isOpen =
      pos.status === 'open' ||
      pos.status === 'tp1_partial' ||
      pos.status === 'tp2_partial';
    const status: QuantLedgerEntry['status'] = isOpen
      ? 'active'
      : pos.netPnlUsd > 0
        ? 'win'
        : 'loss';
    const endMs = pos.closedAt ?? pos.updatedAt ?? nowMs;
    const holdDurationMs = Math.max(0, endMs - pos.openedAt);
    const failure =
      status === 'loss'
        ? classifyFailureReason({
            pnlPct: pos.netPnlPct,
            score: pos.scoreAtEntry,
            holdDurationMs,
          })
        : undefined;

    entries.push({
      id: `pos-${pos.id}`,
      symbol: pos.symbol,
      strategyKey,
      strategyLabelAr: label.labelAr,
      strategyLabelEn: label.labelEn,
      source: pos.executionMode === 'live_binance' ? 'live_spot' : 'paper_spot',
      timeframe: pos.timeframe,
      status,
      pnlPct: Number(pos.netPnlPct.toFixed(2)),
      maxGainPct: Math.max(0, Number(pos.netPnlPct.toFixed(2))),
      scoreAtEntry: pos.scoreAtEntry,
      reliabilityAtEntry: pos.scoreAtEntry,
      entryPrice: pos.entryPrice,
      stopLoss: pos.stopLoss,
      tp1: pos.tp1,
      holdDurationMs,
      failureReasonAr: failure?.ar,
      failureReasonEn: failure?.en,
      createdAt: pos.openedAt,
      closedAt: pos.closedAt,
    });
  }

  entries.sort((a, b) => b.createdAt - a.createdAt);

  const strategyKeys = Array.from(
    new Set<string>([
      'scalpingExplosion',
      'preBreakout',
      'earlyDetection',
      'scalping',
      'momentum',
      'breakout',
      'explosion',
      ...entries.map((e) => e.strategyKey),
    ])
  );

  const strategies: QuantStrategyMetrics[] = strategyKeys.map((key) => {
    const meta = getStrategyLabel(key);
    const subset = entries.filter((e) => e.strategyKey === key);
    const resolved = subset.filter((e) => e.status !== 'active');
    const wins = resolved.filter((e) => e.status === 'win');
    const losses = resolved.filter((e) => e.status === 'loss');
    const active = subset.filter((e) => e.status === 'active');

    const resolvedCount = resolved.length;
    const winsCount = wins.length;
    const lossesCount = losses.length;
    const winRatePct =
      resolvedCount > 0
        ? Number(((winsCount / resolvedCount) * 100).toFixed(1))
        : 0;
    const ci = wilsonConfidenceInterval(winsCount, resolvedCount);

    const grossWinPct = wins.reduce((s, e) => s + Math.max(0, e.pnlPct), 0);
    const grossLossPct = losses.reduce(
      (s, e) => s + Math.abs(Math.min(0, e.pnlPct)),
      0
    );
    const profitFactor =
      grossLossPct > 0
        ? Number((grossWinPct / grossLossPct).toFixed(2))
        : grossWinPct > 0
          ? Number(grossWinPct.toFixed(2))
          : 0;
    const netPnlPct = Number(
      resolved.reduce((s, e) => s + e.pnlPct, 0).toFixed(2)
    );
    const expectancyPct =
      resolvedCount > 0 ? Number((netPnlPct / resolvedCount).toFixed(2)) : 0;
    const avgMaxGainPct =
      subset.length > 0
        ? Number(
            (
              subset.reduce((s, e) => s + e.maxGainPct, 0) / subset.length
            ).toFixed(2)
          )
        : 0;
    const avgHoldMinutes =
      resolvedCount > 0
        ? Math.round(
            resolved.reduce((s, e) => s + e.holdDurationMs, 0) /
              resolvedCount /
              60_000
          )
        : 0;

    // Best performing timeframe for this strategy
    const tfMap = new Map<Timeframe, { wins: number; total: number }>();
    for (const item of resolved) {
      const prev = tfMap.get(item.timeframe) || { wins: 0, total: 0 };
      prev.total++;
      if (item.status === 'win') prev.wins++;
      tfMap.set(item.timeframe, prev);
    }
    let bestTimeframe: Timeframe | 'mixed' = 'mixed';
    let bestTfScore = -1;
    for (const [tf, st] of tfMap.entries()) {
      const wr = st.wins / st.total;
      if (wr > bestTfScore) {
        bestTfScore = wr;
        bestTimeframe = tf;
      }
    }

    let healthStatus: QuantStrategyMetrics['healthStatus'] = 'insufficient_data';
    let lessonAr = 'العينة لا تزال صغيرة (<3 صفقات مغلقة) — يلتزم النظام بالإعدادات الافتراضية دون تعديل.';
    let lessonEn = 'Sample still small (<3 closed trades) — keeping baseline policy locked.';

    if (resolvedCount >= 3) {
      if (winRatePct >= 65 && profitFactor >= 1.5) {
        healthStatus = 'strong';
        lessonAr = `أداء قوي (${winRatePct}% نجاح · PF ${profitFactor}) خاصة على إطار ${bestTimeframe}. يوصى بمنحها أولوية الترجيح.`;
        lessonEn = `Strong performance (${winRatePct}% WR · PF ${profitFactor}) led by ${bestTimeframe}. Warranted higher confluence weight.`;
      } else if (winRatePct >= 48 && expectancyPct >= 0) {
        healthStatus = 'balanced';
        lessonAr = `أداء متوازن (${winRatePct}% نجاح). الحفاظ على فلتر التوافق المتعدد يمنع الصفقات الضعيفة.`;
        lessonEn = `Balanced output (${winRatePct}% WR). Maintaining MTF gate avoids weak trades.`;
      } else {
        healthStatus = 'underperforming';
        lessonAr = `تراجع نسبي (${winRatePct}% نجاح · عائد ${expectancyPct}%). يُنصح برفع الحد الأدنى لنقاط الدخول لهذه الاستراتيجية.`;
        lessonEn = `Underperforming (${winRatePct}% WR · Exp ${expectancyPct}%). Raising min entry threshold is recommended.`;
      }
    }

    return {
      strategyKey: key,
      labelAr: meta.labelAr,
      labelEn: meta.labelEn,
      totalSignals: subset.length,
      resolvedCount,
      winsCount,
      lossesCount,
      activeCount: active.length,
      winRatePct,
      ciLow95Pct: ci.lowPct,
      ciHigh95Pct: ci.highPct,
      profitFactor,
      expectancyPct,
      avgMaxGainPct,
      avgHoldMinutes,
      netPnlPct,
      bestTimeframe,
      healthStatus,
      lessonAr,
      lessonEn,
    };
  });

  strategies.sort(
    (a, b) =>
      b.resolvedCount - a.resolvedCount ||
      b.winRatePct - a.winRatePct ||
      b.totalSignals - a.totalSignals
  );

  // Aggregate failure patterns from losses
  const allLosses = entries.filter((e) => e.status === 'loss');
  const patternBuckets = new Map<string, { count: number; ar: string; en: string }>();
  for (const loss of allLosses) {
    const cls = classifyFailureReason({
      pnlPct: loss.pnlPct,
      score: loss.scoreAtEntry,
      holdDurationMs: loss.holdDurationMs,
    });
    const cur = patternBuckets.get(cls.key) || {
      count: 0,
      ar: cls.ar,
      en: cls.en,
    };
    cur.count++;
    patternBuckets.set(cls.key, cur);
  }

  const MITIGATION_MAP: Record<string, { ar: string; en: string }> = {
    fast_whipsaw_sl: {
      ar: 'انتظار إغلاق الشمعة فوق الدعم أو الدخول قرب المتوسط المتحرك EMA21.',
      en: 'Wait for closed-candle hold or pullbacks toward EMA21.',
    },
    low_confluence_score: {
      ar: 'رفع حد الاعتمادية الأدنى إلى ≥ 74 واشتراط توافق 3 استراتيجيات فأكثر.',
      en: 'Enforce minimum reliability >= 74 and >= 3 aligned strategies.',
    },
    wide_stop_or_trend_reversal: {
      ar: 'تفعيل حارس بيتكوين (BTC Guard) وتجنب الاحتفاظ عند كسر السيولة.',
      en: 'Keep BTC Regime Guard active and exit on liquidity breakdown.',
    },
    resistance_rejection: {
      ar: 'تفعيل جني ربح جزئي عند TP1 وتقريب الهدف عندما يكون الزخم متوسطاً.',
      en: 'Lock partial gains at TP1 and avoid chasing near overhead resistance.',
    },
  };

  const failurePatterns: QuantFailurePattern[] = Array.from(
    patternBuckets.entries()
  )
    .map(([key, info]) => {
      const mit = MITIGATION_MAP[key] || MITIGATION_MAP.resistance_rejection;
      return {
        key,
        labelAr: info.ar,
        labelEn: info.en,
        count: info.count,
        sharePct:
          allLosses.length > 0
            ? Number(((info.count / allLosses.length) * 100).toFixed(1))
            : 0,
        mitigationAr: mit.ar,
        mitigationEn: mit.en,
      };
    })
    .sort((a, b) => b.count - a.count);

  const resolvedAll = entries.filter((e) => e.status !== 'active');
  const winsAll = resolvedAll.filter((e) => e.status === 'win');
  const lossesAll = resolvedAll.filter((e) => e.status === 'loss');
  const overallWinRatePct =
    resolvedAll.length > 0
      ? Number(((winsAll.length / resolvedAll.length) * 100).toFixed(1))
      : 0;
  const grossWinAll = winsAll.reduce((s, e) => s + Math.max(0, e.pnlPct), 0);
  const grossLossAll = lossesAll.reduce(
    (s, e) => s + Math.abs(Math.min(0, e.pnlPct)),
    0
  );
  const overallProfitFactor =
    grossLossAll > 0
      ? Number((grossWinAll / grossLossAll).toFixed(2))
      : grossWinAll > 0
        ? Number(grossWinAll.toFixed(2))
        : 0;
  const overallNetPnlPct = Number(
    resolvedAll.reduce((s, e) => s + e.pnlPct, 0).toFixed(2)
  );
  const overallExpectancyPct =
    resolvedAll.length > 0
      ? Number((overallNetPnlPct / resolvedAll.length).toFixed(2))
      : 0;

  return {
    generatedAt: nowMs,
    totalRecords: entries.length,
    resolvedRecords: resolvedAll.length,
    activeRecords: entries.length - resolvedAll.length,
    overallWinRatePct,
    overallProfitFactor,
    overallExpectancyPct,
    overallNetPnlPct,
    strategies,
    failurePatterns,
    recentEntries: entries.slice(0, 60),
    dataCoverageNoteAr:
      resolvedAll.length >= 10
        ? `سجل موثق من ${resolvedAll.length} صفقة/إشارة مغلقة و ${entries.length - resolvedAll.length} نشطة حالياً.`
        : `توجد ${resolvedAll.length} صفقة مغلقة حالياً — تزداد دقة التعلم التكيفي تلقائياً كلما تجاوز السجل 10 صفقات مغلقة.`,
    dataCoverageNoteEn:
      resolvedAll.length >= 10
        ? `Verified ledger spanning ${resolvedAll.length} closed records and ${entries.length - resolvedAll.length} active positions.`
        : `${resolvedAll.length} closed records logged so far — adaptive precision strengthens automatically once >= 10 closed trades are recorded.`,
  };
}

/**
 * Answers all 5 Strategic Questions for any coin in the scanner:
 * 1) Why this coin?
 * 2) Why this timing?
 * 3) What could fail the trade?
 * 4) Is there a better opportunity right now?
 * 5) What did the system learn from past trades?
 */
export function answerFiveTradeQuestions(params: {
  coin: UnifiedScanResult;
  allResults: UnifiedScanResult[];
  ledger: QuantPerformanceLedger;
  btcRegime?: BtcRegimeSnapshot | null;
  adaptiveState?: AdaptiveIntelligenceState | null;
  nowMs?: number;
}): QuantFiveQuestionsAnswer {
  const { coin, allResults, ledger, btcRegime, adaptiveState } = params;
  const nowMs = params.nowMs ?? Date.now();
  const timeframe: Timeframe =
    coin.scalpingExplosion?.timeframe || coin.earlyDetection.timeframe;
  const rel = coin.reliabilityScore ?? coin.totalScore;
  const glow = getSetupGlowTier(coin);
  const isHazard =
    coin.riskLevel === 'high' ||
    coin.ignition.stage === 'late_chasing' ||
    coin.earlyDetection.classification === 'Failed Breakout';
  const importanceTier: QuantFiveQuestionsAnswer['importanceTier'] = isHazard
    ? 'warning'
    : glow === 'elite'
      ? 'elite'
      : glow === 'verified'
        ? 'verified'
        : 'standard';

  const aligned = coin.ignition.alignedStrategiesCount;
  const totalStrats = coin.ignition.totalStrategies || 8;
  const votedNames = coin.ignition.strategyVotes
    .filter((v) => v.aligned || v.score >= 60)
    .map((v) => v.labelEn);

  // Q1: Why this coin?
  const q1PointsAr: string[] = [
    `توافق ${aligned} من أصل ${totalStrats} محركات فنية (تقييم موحد ${coin.totalScore}/100 واعتمادية ${rel}%).`,
    `تدفق شراء فعلي (Taker Buy): ${coin.ignition.takerBuyPct.toFixed(1)}% مع تضاعف حجم التداول ${coin.primaryIndicators.volumeRatio20.toFixed(2)}x.`,
    `سيولة سوق عميقة: $${(coin.quoteVolume / 1_000_000).toFixed(1)}M خلال 24 ساعة${coin.ignition.spreadPct !== null ? ` وسبريد ${coin.ignition.spreadPct.toFixed(3)}%` : ''}.`,
  ];
  const q1PointsEn: string[] = [
    `${aligned} of ${totalStrats} strategy engines aligned (Score ${coin.totalScore}/100, Reliability ${rel}%).`,
    `Order-flow Taker Buy dominance at ${coin.ignition.takerBuyPct.toFixed(1)}% with ${coin.primaryIndicators.volumeRatio20.toFixed(2)}x relative volume.`,
    `24h liquidity depth of $${(coin.quoteVolume / 1_000_000).toFixed(1)}M${coin.ignition.spreadPct !== null ? ` and ${coin.ignition.spreadPct.toFixed(3)}% spread` : ''}.`,
  ];
  if (coin.preExplosion?.squeeze.isSqueezeOn) {
    q1PointsAr.push(
      `ضغط سعري نشط (BB Percentile ${Math.round(coin.primaryIndicators.bollinger.widthPercentile)}) يسبق عادةً حركة توسع حادة.`
    );
    q1PointsEn.push(
      `Active volatility squeeze (BB Percentile ${Math.round(coin.primaryIndicators.bollinger.widthPercentile)}) preceding potential expansion.`
    );
  } else if (coin.appearanceReasonsAr[0]) {
    q1PointsAr.push(coin.appearanceReasonsAr[0]);
    if (coin.appearanceReasonsEn[0]) q1PointsEn.push(coin.appearanceReasonsEn[0]);
  }

  // Q2: Why this timing?
  const candleAr = getCandleRemainingInfo(timeframe, nowMs, 'ar');
  const candleEn = getCandleRemainingInfo(timeframe, nowMs, 'en');
  const distPct = coin.ignition.distanceToEntryPct;
  const btcLabelAr = btcRegime
    ? `${btcRegime.labelAr} (${btcRegime.change1hPct >= 0 ? '+' : ''}${btcRegime.change1hPct.toFixed(2)}% / س)`
    : 'بيتكوين متوازن';
  const btcLabelEn = btcRegime
    ? `${btcRegime.labelEn} (${btcRegime.change1hPct >= 0 ? '+' : ''}${btcRegime.change1hPct.toFixed(2)}% / 1h)`
    : 'BTC Neutral';

  const q2PointsAr: string[] = [
    `المرحلة الحالية: ${coin.ignition.stageAr} — ${coin.ignition.entryProximityAr}.`,
    `نافذة الشمعة الحالية (${timeframe}): ${candleAr.text} لإغلاق الشمعة وتأكيد الزخم.`,
    `توافق الأطر المتعددة (MTF): ${coin.mtf.aligned ? 'متوافق صعوداً (5m + 15m + 1h)' : 'توافق جزئي — راقب التأكيد'}.`,
    `حالة السوق العام (BTC Guard): ${btcLabelAr}.`,
  ];
  const q2PointsEn: string[] = [
    `Current lifecycle stage: ${coin.ignition.stageEn} — ${coin.ignition.entryProximityEn}.`,
    `Active ${timeframe} candle window: ${candleEn.text} until bar close.`,
    `MTF structure: ${coin.mtf.aligned ? 'Bullish alignment across timeframes' : 'Partial alignment — monitor confirmation'}.`,
    `Macro BTC Guard: ${btcLabelEn}.`,
  ];

  // Q3: What factors could invalidate / fail the trade?
  const invalidationPrice = coin.referenceLevels.stopLoss;
  const invalidationDistPct =
    coin.price > 0 && invalidationPrice > 0
      ? Number((((invalidationPrice - coin.price) / coin.price) * 100).toFixed(2))
      : 0;
  const risksAr: string[] = [
    ...coin.negativeFactorsAr.slice(0, 3),
    ...coin.ignition.warningsAr.slice(0, 2),
  ];
  const risksEn: string[] = [
    ...coin.negativeFactorsEn.slice(0, 3),
    ...coin.ignition.warningsEn.slice(0, 2),
  ];
  if (coin.primaryIndicators.rsi >= 70) {
    risksAr.unshift(
      `تشبع شراء مرتفع (RSI ${coin.primaryIndicators.rsi.toFixed(1)}) يرفع احتمال جني الأرباح المفاجئ.`
    );
    risksEn.unshift(
      `Elevated RSI (${coin.primaryIndicators.rsi.toFixed(1)}) increases short-term pullback risk.`
    );
  }
  if (coin.referenceLevels.riskRewardRatio < 1.5) {
    risksAr.push(
      `معامل العائد إلى المخاطرة منخفض نسبياً (1:${coin.referenceLevels.riskRewardRatio.toFixed(2)}).`
    );
    risksEn.push(
      `Modest Reward-to-Risk ratio (1:${coin.referenceLevels.riskRewardRatio.toFixed(2)}).`
    );
  }
  if (btcRegime?.blockNewAltcoinAlerts) {
    risksAr.unshift('بيتكوين في وضع ضغط حاد — أي هبوط إضافي قد يسحب العملات البديلة.');
    risksEn.unshift('BTC Regime is Risk-Off — altcoins face elevated correlation drag.');
  }
  if (risksAr.length === 0) {
    risksAr.push(
      `إبطال الفرضية فنياً إذا أغلق السعر أسفل ${invalidationPrice.toFixed(invalidationPrice >= 1 ? 4 : 6)} (${invalidationDistPct}%).`
    );
    risksEn.push(
      `Technical invalidation if price closes below ${invalidationPrice.toFixed(invalidationPrice >= 1 ? 4 : 6)} (${invalidationDistPct}%).`
    );
  }

  // Q4: Is there a better opportunity right now?
  const rankedPeers = [...allResults].sort(compareSignalsDescending);
  const currentIdx = rankedPeers.findIndex((x) => x.symbol === coin.symbol);
  const currentRank = currentIdx >= 0 ? currentIdx + 1 : 1;
  const leader = rankedPeers[0];
  const hasBetter = Boolean(
    leader &&
      leader.symbol !== coin.symbol &&
      ((leader.reliabilityScore ?? leader.totalScore) > rel ||
        getSetupGlowTier(leader) === 'elite' && glow !== 'elite')
  );
  const comparisonPointsAr: string[] = [];
  const comparisonPointsEn: string[] = [];
  if (hasBetter && leader) {
    const lRel = leader.reliabilityScore ?? leader.totalScore;
    comparisonPointsAr.push(
      `تتفوق ${leader.symbol} باعتمادية ${lRel}% (مقابل ${rel}%) وتوافق ${leader.ignition.alignedStrategiesCount}/${leader.ignition.totalStrategies} استراتيجيات.`
    );
    comparisonPointsEn.push(
      `${leader.symbol} leads with ${lRel}% reliability (vs ${rel}%) and ${leader.ignition.alignedStrategiesCount}/${leader.ignition.totalStrategies} aligned engines.`
    );
    comparisonPointsAr.push(
      `حالة دخول ${leader.symbol}: ${leader.ignition.entryProximityAr} · درجة ${leader.totalScore}/100.`
    );
    comparisonPointsEn.push(
      `${leader.symbol} entry state: ${leader.ignition.entryProximityEn} · Score ${leader.totalScore}/100.`
    );
  } else {
    comparisonPointsAr.push(
      `${coin.symbol} هي حالياً #${currentRank} بين ${rankedPeers.length} عملة مفحوصة ولا توجد فرصة تتفوق عليها بوضوح في هذه اللحظة.`
    );
    comparisonPointsEn.push(
      `${coin.symbol} currently ranks #${currentRank} out of ${rankedPeers.length} scanned pairs with no strictly superior setup available.`
    );
  }

  // Q5: What did the system learn from past trades?
  const dominantStrat =
    coin.scalpingExplosion.score >= coin.preBreakout.score &&
    coin.scalpingExplosion.score >= coin.earlyDetection.score
      ? 'scalpingExplosion'
      : coin.preBreakout.score >= coin.earlyDetection.score
        ? 'preBreakout'
        : 'earlyDetection';
  const stratStat = ledger.strategies.find((s) => s.strategyKey === dominantStrat);
  const lessonsAr: string[] = [];
  const lessonsEn: string[] = [];
  if (stratStat && stratStat.resolvedCount > 0) {
    lessonsAr.push(
      `سجل استراتيجية «${stratStat.labelAr}»: نسبة نجاح ${stratStat.winRatePct}% عبر ${stratStat.resolvedCount} صفقة مغلقة (PF ${stratStat.profitFactor}).`
    );
    lessonsEn.push(
      `${stratStat.labelEn} historical ledger: ${stratStat.winRatePct}% win rate across ${stratStat.resolvedCount} closed setups (PF ${stratStat.profitFactor}).`
    );
    lessonsAr.push(stratStat.lessonAr);
    lessonsEn.push(stratStat.lessonEn);
  } else {
    lessonsAr.push(
      'لم تسجل هذه الاستراتيجية بعد ≥3 صفقات مغلقة كافية — يعتمد الترجيح على المعايير المؤسسية المضبوطة مسبقاً.'
    );
    lessonsEn.push(
      'Fewer than 3 closed trades logged for this engine yet — relying on baseline institutional calibration.'
    );
  }
  if (ledger.failurePatterns[0]) {
    lessonsAr.push(
      `أهم درس من الخسائر السابقة: ${ledger.failurePatterns[0].mitigationAr}`
    );
    lessonsEn.push(
      `Top historical loss lesson: ${ledger.failurePatterns[0].mitigationEn}`
    );
  }

  const appliedCount =
    adaptiveState?.adjustments.filter((a) => a.status === 'applied').length ?? 0;
  const adaptiveAdjustmentAr =
    appliedCount > 0
      ? `الذكاء التكيفي مفعّل (${appliedCount} تعديلات منضبطة مطبقة على أوزان الدخول).`
      : 'السياسة التكيفية في وضع المراقبة المنضبطة (الأوزان المرجعية مفعلة بأمان).';
  const adaptiveAdjustmentEn =
    appliedCount > 0
      ? `Adaptive Intelligence active (${appliedCount} bounded adjustments applied).`
      : 'Adaptive Policy in supervised observation mode (baseline weights active).';

  let verdictAction: QuantFiveQuestionsAnswer['verdictAction'] = 'watch_early';
  if (isHazard) {
    verdictAction = 'avoid';
  } else if (
    !btcRegime?.blockNewAltcoinAlerts &&
    importanceTier === 'elite' &&
    Math.abs(distPct) <= 1.2 &&
    coin.primaryIndicators.rsi < 72
  ) {
    verdictAction = 'enter_now';
  } else if (coin.primaryIndicators.rsi >= 72 || distPct > 1.8) {
    verdictAction = 'wait_pullback';
  }

  return {
    symbol: coin.symbol,
    timeframe,
    price: coin.price,
    score: coin.totalScore,
    reliabilityScore: rel,
    importanceTier,
    verdictAction,
    q1WhyCoin: {
      headlineAr:
        aligned >= 5
          ? `إجماع استثنائي من ${aligned}/${totalStrats} محركات مع تدفق شراء صافي`
          : `اختيار مدعوم بتوافق ${aligned}/${totalStrats} استراتيجيات وسيولة نشطة`,
      headlineEn:
        aligned >= 5
          ? `High-conviction consensus across ${aligned}/${totalStrats} engines`
          : `Backed by ${aligned}/${totalStrats} engine alignment & active flow`,
      pointsAr: q1PointsAr,
      pointsEn: q1PointsEn,
      alignedStrategiesCount: aligned,
      totalStrategies: totalStrats,
      topDrivers: votedNames.slice(0, 4),
    },
    q2WhyTiming: {
      headlineAr:
        coin.ignition.stage === 'ignition_entry'
          ? 'توقيت انطلاق مبكر — السعر داخل نطاق الدخول والشمعة نشطة'
          : coin.preExplosion?.lifecycle.stage === 'Pre-Breakout'
            ? 'توقيت تراكم ما قبل الاختراق — قبل اكتمال الانفجار السعري'
            : `${coin.ignition.stageAr} · ${candleAr.text}`,
      headlineEn:
        coin.ignition.stage === 'ignition_entry'
          ? 'Early ignition timing — price inside optimal entry zone'
          : coin.preExplosion?.lifecycle.stage === 'Pre-Breakout'
            ? 'Pre-Breakout coil timing — positioned ahead of expansion'
            : `${coin.ignition.stageEn} · ${candleEn.text}`,
      pointsAr: q2PointsAr,
      pointsEn: q2PointsEn,
      remainingCandleTextAr: candleAr.text,
      remainingCandleTextEn: candleEn.text,
      entryProximityAr: coin.ignition.entryProximityAr,
      entryProximityEn: coin.ignition.entryProximityEn,
      btcRegimeLabelAr: btcLabelAr,
      btcRegimeLabelEn: btcLabelEn,
    },
    q3FailureRisks: {
      headlineAr: isHazard
        ? 'تحذير مخاطر مرتفعة — احتمال مطاردة أو كسر كاذب'
        : `نقطة إبطال الفرضية عند $${invalidationPrice.toFixed(invalidationPrice >= 1 ? 4 : 6)} (${invalidationDistPct}%)`,
      headlineEn: isHazard
        ? 'Elevated risk warning — potential chasing or false break'
        : `Technical invalidation at $${invalidationPrice.toFixed(invalidationPrice >= 1 ? 4 : 6)} (${invalidationDistPct}%)`,
      invalidationPrice,
      invalidationDistPct,
      riskLevel: coin.riskLevel,
      risksAr,
      risksEn,
    },
    q4BetterAlternative: {
      hasBetter,
      betterSymbol: hasBetter ? leader?.symbol : undefined,
      betterScore: hasBetter ? leader?.totalScore : undefined,
      betterReliability: hasBetter
        ? (leader?.reliabilityScore ?? leader?.totalScore)
        : undefined,
      currentRank,
      totalCandidates: rankedPeers.length,
      headlineAr: hasBetter && leader
        ? `توجد فرصة أعلى ترتيباً: ${leader.symbol} (${leader.reliabilityScore ?? leader.totalScore}% اعتمادية)`
        : `لا توجد فرصة أفضل حالياً — ${coin.symbol} في الصدارة (#${currentRank})`,
      headlineEn: hasBetter && leader
        ? `Higher-ranked peer detected: ${leader.symbol} (${leader.reliabilityScore ?? leader.totalScore}% Rel)`
        : `Top tier pick — ${coin.symbol} ranks #${currentRank} right now`,
      comparisonPointsAr,
      comparisonPointsEn,
    },
    q5LearnedFromPast: {
      strategyKey: dominantStrat,
      strategySampleCount: stratStat?.resolvedCount ?? 0,
      strategyWinRatePct: stratStat?.winRatePct ?? 0,
      headlineAr:
        stratStat && stratStat.resolvedCount > 0
          ? `متعلم من ${stratStat.resolvedCount} صفقات سابقة بنسبة نجاح ${stratStat.winRatePct}%`
          : 'مبني على قواعد المعايرة المؤسسية بانتظار إغلاق صفقات كافية',
      headlineEn:
        stratStat && stratStat.resolvedCount > 0
          ? `Informed by ${stratStat.resolvedCount} closed trades (${stratStat.winRatePct}% WR)`
          : 'Baseline institutional rules active pending larger closed sample',
      lessonsAr,
      lessonsEn,
      adaptiveAdjustmentAr,
      adaptiveAdjustmentEn,
    },
  };
}

const ARCHETYPE_METADATA: Record<
  QuantStrategyArchetypeId,
  {
    nameAr: string;
    nameEn: string;
    taglineAr: string;
    taglineEn: string;
    whyItWorksAr: string;
    whyItWorksEn: string;
    idealTimeframe: Timeframe;
    entryRuleAr: string;
    entryRuleEn: string;
    avoidRuleAr: string;
    avoidRuleEn: string;
    ledgerKey: string;
  }
> = {
  instant_ignition: {
    nameAr: 'انطلاق السكالبينج الفوري',
    nameEn: 'Instant Ignition Scalp',
    taglineAr: 'التقاط الشرارة الأولى عند تقاطع السيولة والزخم',
    taglineEn: 'Catch the initial impulse right as buy flow ignites',
    whyItWorksAr:
      'تجمع بين تدفق الشراء الحقيقي (>56%) وتضاعف الصفقات على فريم 5m–15m بينما السعر لا يزال قريباً من نقطة الدخول.',
    whyItWorksEn:
      'Combines dominant Taker Buy flow (>56%) and trade-frequency surge on 5m–15m while price remains close to ideal entry.',
    idealTimeframe: '5m',
    entryRuleAr: 'ادخل عند توافق >=4 محركات وابتعاد <=1.2% عن سعر الدخول المرجعي.',
    entryRuleEn: 'Enter when >=4 engines align and price is within 1.2% of entry reference.',
    avoidRuleAr: 'تُرفض الصفقة إذا وصل مؤشر RSI >= 73 أو دخلت مرحلة المطاردة المتأخرة.',
    avoidRuleEn: 'Blocked automatically when RSI >= 73 or late chasing triggers.',
    ledgerKey: 'scalpingExplosion',
  },
  pre_explosion_squeeze: {
    nameAr: 'قنص ما قبل الانفجار',
    nameEn: 'Pre-Explosion Squeeze',
    taglineAr: 'الدخول أثناء الانضغاط الهادئ قبل كسر المقاومة',
    taglineEn: 'Position inside tight BB compression before breakout',
    whyItWorksAr:
      'تلتقط العملات المضغوطة سعرياً مع تجميع سيولة صامت قبل تمدد البولينجر، ما يمنح أفضل نسبة عائد إلى مخاطرة.',
    whyItWorksEn:
      'Captures compressed Bollinger bands with quiet accumulation before volatility expansion, maximizing Reward:Risk.',
    idealTimeframe: '15m',
    entryRuleAr: 'ضغط بولينجر <= P35 وتجميع صاعد قرب سقف المقاومة (<2.2%).',
    entryRuleEn: 'BB squeeze <= P35 with quiet accumulation within 2.2% of resistance.',
    avoidRuleAr: 'تجنب العملات ذات السيولة الضعيفة أو الخالية من زخم الشراء الصافي.',
    avoidRuleEn: 'Avoid low liquidity or weak taker buy accumulation.',
    ledgerKey: 'preBreakout',
  },
  smart_pullback: {
    nameAr: 'ارتداد الدعم المؤسسي',
    nameEn: 'Smart Pullback Rebound',
    taglineAr: 'شراء هادئ عند مناطق التوازن والارتداد المدعوم',
    taglineEn: 'Disciplined pullback bounce near EMA21 & structural support',
    whyItWorksAr:
      'بدلاً من مطاردة الشموع الخضراء، تنتظر تراجعاً صحياً قرب المتوسطات والدعم مع ظهور شمعة ارتداد مؤكدة.',
    whyItWorksEn:
      'Instead of chasing extended green candles, enters healthy pullbacks near support & EMA21 with reversal confirmation.',
    idealTimeframe: '15m',
    entryRuleAr: 'تشبع هادئ RSI <= 58 مع قرب الدعم (<2%) وتوافق الاتجاه الأعلى.',
    entryRuleEn: 'Calm RSI <= 58 near support (<2%) backed by higher-timeframe alignment.',
    avoidRuleAr: 'لا تدخل إذا انكسر الدعم على إغلاق 15m أو تحول بيتكوين للهبوط الحاد.',
    avoidRuleEn: 'Skip if 15m candle closes below support or BTC enters Risk-Off.',
    ledgerKey: 'earlyDetection',
  },
  momentum_breakout: {
    nameAr: 'اختراق الزخم المؤكد',
    nameEn: 'Confirmed Momentum Breakout',
    taglineAr: 'مرافقة الاختراق المدعوم بحجم تداول >= 1.4x وتوافق MTF',
    taglineEn: 'Ride validated breakouts backed by >=1.4x volume & MTF sync',
    whyItWorksAr:
      'تتجنب الاختراقات الوهمية عبر اشتراط تضاعف الحجم وتوافق الأطر المتعددة قبل تأكيد استمرار الموجة.',
    whyItWorksEn:
      'Filters false breakouts by requiring real volume expansion (>=1.4x) and multi-timeframe trend confirmation.',
    idealTimeframe: '15m',
    entryRuleAr: 'توافق MTF صاعد + حجم تداول >= 1.4x + هامش ربح واضح للهدف الأول.',
    entryRuleEn: 'Bullish MTF alignment + >=1.4x relative volume + clean room to TP1.',
    avoidRuleAr: 'ممنوع الدخول بعد ابتعاد السعر أكثر من 2.5% عن نقطة الاختراق.',
    avoidRuleEn: 'Never chase once price extends >2.5% above breakout.',
    ledgerKey: 'breakout',
  },
};

function classifyQuantStrategyArchetype(r: UnifiedScanResult): QuantStrategyArchetypeId {
  const compressionPct =
    r.preExplosion?.squeeze.bbWidthPercentile ??
    r.primaryIndicators.bollinger.widthPercentile;
  const distEntry = Math.abs(r.ignition.distanceToEntryPct);

  if (
    (r.ignition.stage === 'ignition_entry' ||
      r.scalpingExplosion.phase === 'ignition_starting' ||
      r.scalpingExplosion.phase === 'exploding_now') &&
    r.ignition.alignedStrategiesCount >= 4 &&
    r.ignition.takerBuyPct >= 56 &&
    distEntry <= 1.25
  ) {
    return 'instant_ignition';
  }

  if (
    compressionPct <= 35 ||
    r.preExplosion?.squeeze.isSqueezeOn ||
    r.pumpCandidate?.stage === 'imminent_pump_setup' ||
    r.preBreakout.score >= 66
  ) {
    return 'pre_explosion_squeeze';
  }

  if (
    r.primaryIndicators.rsi <= 58 &&
    (r.primaryIndicators.nearSupport ||
      r.primaryIndicators.hammer ||
      r.primaryIndicators.engulfing ||
      r.price <= r.primaryIndicators.ema21 * 1.015)
  ) {
    return 'smart_pullback';
  }

  return 'momentum_breakout';
}

function computeTriggerCountdownWindow(params: {
  coin: UnifiedScanResult;
  archetype: QuantStrategyArchetypeId;
  timeframe: Timeframe;
  compressionPct: number;
  distBreakout: number;
  nowMs: number;
}): {
  estimatedSecondsRemaining: number;
  triggerDeadlineMs: number;
  candleCloseAtMs: number;
  readinessPct: number;
} {
  const { coin, archetype, timeframe, compressionPct, distBreakout, nowMs } = params;
  const candle = getCandleRemainingInfo(timeframe, nowMs, 'en');
  const candleRemSec = Math.max(45, Math.round(candle.remainingMs / 1000));
  const candleCloseAtMs = nowMs + candle.remainingMs;
  const absDistBreak = Math.abs(distBreakout);
  const absDistEntry = Math.abs(coin.ignition.distanceToEntryPct);
  const takerBonusSec = Math.max(0, (coin.ignition.takerBuyPct - 55) * 8);
  const volBonusSec = Math.max(0, (coin.primaryIndicators.volumeRatio20 - 1.2) * 45);

  let estSec: number;
  if (archetype === 'instant_ignition') {
    const raw = Math.round(45 + absDistEntry * 95 + Math.max(0, 220 - takerBonusSec - volBonusSec) * 0.45);
    estSec = Math.max(35, Math.min(260, Math.min(candleRemSec, raw)));
  } else if (archetype === 'pre_explosion_squeeze') {
    const raw = Math.round(
      95 +
        absDistBreak * 140 +
        Math.max(0, compressionPct - 10) * 6 -
        takerBonusSec * 0.5
    );
    estSec = Math.max(75, Math.min(Math.max(300, candleRemSec), raw));
  } else if (archetype === 'smart_pullback') {
    const raw = Math.round(140 + absDistEntry * 130 + (coin.primaryIndicators.rsi > 52 ? 90 : 0));
    estSec = Math.max(90, Math.min(Math.max(360, candleRemSec), raw));
  } else {
    const raw = Math.round(110 + absDistBreak * 120 - volBonusSec * 0.4);
    estSec = Math.max(60, Math.min(Math.max(320, candleRemSec), raw));
  }

  const readinessBase = Math.round(
    Math.min(
      98,
      Math.max(
        52,
        100 -
          (estSec / Math.max(600, candleRemSec)) * 32 +
          (coin.ignition.takerBuyPct >= 60 ? 6 : 0) -
          Math.max(0, absDistEntry - 0.8) * 6
      )
    )
  );

  return {
    estimatedSecondsRemaining: estSec,
    triggerDeadlineMs: nowMs + estSec * 1000,
    candleCloseAtMs,
    readinessPct: readinessBase,
  };
}

function buildEntryPlan(coin: UnifiedScanResult): QuantEntryPlan {
  const refs = coin.referenceLevels;
  const optimalEntry =
    coin.entryPrice && coin.entryPrice > 0 ? coin.entryPrice : refs.entryPrice;
  const invalidation = refs.stopLoss > 0 ? refs.stopLoss : refs.invalidationLevel;
  const tp1Pct =
    optimalEntry > 0 ? Number((((refs.tp1 - optimalEntry) / optimalEntry) * 100).toFixed(2)) : 0;
  const tp2Pct =
    optimalEntry > 0 ? Number((((refs.tp2 - optimalEntry) / optimalEntry) * 100).toFixed(2)) : 0;
  const tp3Pct =
    optimalEntry > 0 ? Number((((refs.tp3 - optimalEntry) / optimalEntry) * 100).toFixed(2)) : 0;
  const riskPct =
    optimalEntry > 0
      ? Number((Math.abs((optimalEntry - invalidation) / optimalEntry) * 100).toFixed(2))
      : 0;

  return {
    optimalEntry,
    entryZoneLow: refs.watchZoneLow,
    entryZoneHigh: refs.watchZoneHigh,
    invalidation,
    tp1: refs.tp1,
    tp2: refs.tp2,
    tp3: refs.tp3,
    tp1Pct,
    tp2Pct,
    tp3Pct,
    riskPct,
    riskRewardRatio: Number((refs.riskRewardRatio || 1.5).toFixed(2)),
    distanceToEntryPct: Number((coin.ignition.distanceToEntryPct || 0).toFixed(2)),
  };
}

/**
 * Curated 4 Strong Simplified Strategy Playbooks linked to empirical ledger metrics
 * and real-time matching candidates count.
 */
export function buildQuantStrategyPlaybooks(
  ledger: QuantPerformanceLedger,
  opportunities: EarlyOpportunityCandidate[]
): QuantStrategyPlaybook[] {
  const ids: QuantStrategyArchetypeId[] = [
    'instant_ignition',
    'pre_explosion_squeeze',
    'smart_pullback',
    'momentum_breakout',
  ];

  return ids.map((id) => {
    const meta = ARCHETYPE_METADATA[id];
    const stat = ledger.strategies.find((s) => s.strategyKey === meta.ledgerKey);
    const matchingCount = opportunities.filter(
      (o) => o.strategyArchetype === id
    ).length;

    return {
      id,
      nameAr: meta.nameAr,
      nameEn: meta.nameEn,
      taglineAr: meta.taglineAr,
      taglineEn: meta.taglineEn,
      whyItWorksAr: meta.whyItWorksAr,
      whyItWorksEn: meta.whyItWorksEn,
      idealTimeframe: meta.idealTimeframe,
      entryRuleAr: meta.entryRuleAr,
      entryRuleEn: meta.entryRuleEn,
      avoidRuleAr: meta.avoidRuleAr,
      avoidRuleEn: meta.avoidRuleEn,
      matchingCount,
      winRatePct: stat?.winRatePct ?? 0,
      profitFactor: stat?.profitFactor ?? 0,
      expectancyPct: stat?.expectancyPct ?? 0,
      resolvedCount: stat?.resolvedCount ?? 0,
    };
  });
}

/**
 * Phase 2: Early Opportunity Hunter & Countdown Prioritization
 * Identifies high-conviction pre-completion & early-ignition setups BEFORE vertical extension,
 * classifies each into 1 of 4 simplified strong strategies, builds exact entry/target plans,
 * explains the convincing reason, and sorts strictly ascending by remaining trigger time.
 */
export function huntEarlyOpportunities(params: {
  results: UnifiedScanResult[];
  ledger: QuantPerformanceLedger;
  btcRegime?: BtcRegimeSnapshot | null;
  adaptiveState?: AdaptiveIntelligenceState | null;
  archetypeFilter?: QuantStrategyArchetypeId | 'all';
  limit?: number;
  nowMs?: number;
}): EarlyOpportunityCandidate[] {
  const nowMs = params.nowMs ?? Date.now();
  const limit = params.limit ?? 50;

  // Exclude only true chasing traps / broken structures so Quant Intelligence ranks the full active scan
  const filtered = params.results.filter((r) => {
    if (r.ignition.stage === 'late_chasing') return false;
    if (r.pumpCandidate?.alreadyExtended) return false;
    if (r.primaryIndicators.rsi >= 74) return false;
    if (r.earlyDetection.classification === 'Failed Breakout') return false;

    const archetype = classifyQuantStrategyArchetype(r);
    if (
      params.archetypeFilter &&
      params.archetypeFilter !== 'all' &&
      archetype !== params.archetypeFilter
    ) {
      return false;
    }
    return true;
  });

  const enriched = filtered.map((r) => {
    const archetype = classifyQuantStrategyArchetype(r);
    const meta = ARCHETYPE_METADATA[archetype];
    const peScore = r.preExplosion?.preExplosionScore ?? r.preBreakout.score;
    const compressionPct = Math.round(
      r.preExplosion?.squeeze.bbWidthPercentile ??
        r.primaryIndicators.bollinger.widthPercentile
    );
    const distBreakout =
      r.pumpCandidate?.distanceToBreakoutPct ??
      r.preExplosion?.lifecycle.distanceToBreakoutPct ??
      r.ignition.distanceToEntryPct;
    const tf: Timeframe =
      archetype === 'instant_ignition'
        ? r.scalpingExplosion?.timeframe || '5m'
        : r.preBreakout.timeframe || r.earlyDetection.timeframe;

    const timing = computeTriggerCountdownWindow({
      coin: r,
      archetype,
      timeframe: tf,
      compressionPct,
      distBreakout,
      nowMs,
    });

    const entryPlan = buildEntryPlan(r);
    const fiveQuestions = answerFiveTradeQuestions({
      coin: r,
      allResults: params.results,
      ledger: params.ledger,
      btcRegime: params.btcRegime,
      adaptiveState: params.adaptiveState,
      nowMs,
    });

    const winAr = estimatePumpRemainingWindow(
      {
        stage: r.pumpCandidate?.stage || 'accumulation_coil',
        distanceToBreakoutPct: distBreakout,
        timeframe: tf,
        alreadyExtended: r.pumpCandidate?.alreadyExtended,
      },
      nowMs,
      'ar'
    );
    const winEn = estimatePumpRemainingWindow(
      {
        stage: r.pumpCandidate?.stage || 'accumulation_coil',
        distanceToBreakoutPct: distBreakout,
        timeframe: tf,
        alreadyExtended: r.pumpCandidate?.alreadyExtended,
      },
      nowMs,
      'en'
    );

    const aligned = r.ignition.alignedStrategiesCount;
    const totalStrats = r.ignition.totalStrategies || 8;
    const rel = Math.round(r.reliabilityScore ?? r.totalScore);
    const takerStr = r.ignition.takerBuyPct.toFixed(1);
    const volStr = r.primaryIndicators.volumeRatio20.toFixed(2);

    const triggerReasonAr =
      archetype === 'instant_ignition'
        ? `توافق ${aligned}/${totalStrats} محركات مع سيولة شراء ${takerStr}% وتضاعف حجم ${volStr}x — السعر داخل نطاق الانطلاق المباشر (${entryPlan.distanceToEntryPct >= 0 ? '+' : ''}${entryPlan.distanceToEntryPct}%).`
        : archetype === 'pre_explosion_squeeze'
          ? `انضغاط سعري شديد (P${compressionPct}) مع تجميع شراء ${takerStr}% والاقتراب بنسبة ${Math.abs(distBreakout).toFixed(2)}% من سقف الانفجار.`
          : archetype === 'smart_pullback'
            ? `تهدئة صحية عند RSI ${r.primaryIndicators.rsi.toFixed(1)} قرب الدعم مع استمرار استحواذ الشراء (${takerStr}%) وعائد مخاطرة 1:${entryPlan.riskRewardRatio}.`
            : `زخم اختراق متصاعد بحجم ${volStr}x وتوافق الأطر الزمنية مع هامش صعود +${entryPlan.tp1Pct}% للهدف الأول.`;

    const triggerReasonEn =
      archetype === 'instant_ignition'
        ? `${aligned}/${totalStrats} engines aligned with ${takerStr}% Taker Buy & ${volStr}x volume — price sits inside launch zone (${entryPlan.distanceToEntryPct >= 0 ? '+' : ''}${entryPlan.distanceToEntryPct}%).`
        : archetype === 'pre_explosion_squeeze'
          ? `Tight BB compression (P${compressionPct}) with ${takerStr}% Taker accumulation sitting ${Math.abs(distBreakout).toFixed(2)}% below breakout ceiling.`
          : archetype === 'smart_pullback'
            ? `Calm pullback (RSI ${r.primaryIndicators.rsi.toFixed(1)}) near structural support with ${takerStr}% buyer absorption and 1:${entryPlan.riskRewardRatio} R:R.`
            : `Expanding breakout momentum on ${volStr}x relative volume and MTF alignment with +${entryPlan.tp1Pct}% room to TP1.`;

    const convincingProofAr = [
      `اجتياز فحص السيولة: $${(r.quoteVolume / 1_000_000).toFixed(1)}M / 24س · اعتمادية ${rel}%`,
      `خطة دخول واضحة: عائد إلى مخاطرة 1:${entryPlan.riskRewardRatio} (+${entryPlan.tp1Pct}% للهدف الأول مقابل إبطال -${entryPlan.riskPct}%)`,
      r.mtf.aligned
        ? 'الأطر الزمنية متوافقة صعوداً دون تعارض'
        : `قوة المحرك المبكر ${Math.round(peScore)}/100 بدون تشبع مطاردة (RSI ${r.primaryIndicators.rsi.toFixed(0)})`,
    ];

    const convincingProofEn = [
      `Liquidity passed: $${(r.quoteVolume / 1_000_000).toFixed(1)}M 24h · ${rel}% Reliability`,
      `Clear trade math: 1:${entryPlan.riskRewardRatio} R:R (+${entryPlan.tp1Pct}% TP1 vs -${entryPlan.riskPct}% invalidation)`,
      r.mtf.aligned
        ? 'Multi-timeframe trend cleanly aligned bullish'
        : `Pre-explosion engine strength ${Math.round(peScore)}/100 with zero chasing (RSI ${r.primaryIndicators.rsi.toFixed(0)})`,
    ];

    const isStrongTier =
      r.riskLevel !== 'high' &&
      (r.referenceLevels?.riskRewardRatio ?? 0) >= 1.25 &&
      (peScore >= 55 || r.totalScore >= 60);
    const isDevelopingTier =
      r.riskLevel !== 'high' && (peScore >= 42 || r.totalScore >= 46);
    const tierRank = isStrongTier ? 0 : isDevelopingTier ? 1 : 2;

    return {
      tierRank,
      candidate: {
        symbol: r.symbol,
        baseAsset: r.baseAsset,
        price: r.price,
        priceChangePercent: r.priceChangePercent,
        timeframe: tf,
        earlyScore: Math.round(r.earlyDetection.score),
        preExplosionScore: Math.round(peScore),
        totalScore: Math.round(r.totalScore),
        reliabilityScore: rel,
        alignedStrategiesCount: aligned,
        totalStrategies: totalStrats,
        compressionPct,
        distanceToBreakoutPct: Number(distBreakout.toFixed(2)),
        takerBuyPct: Number(r.ignition.takerBuyPct.toFixed(1)),
        volumeRatio20: Number(r.primaryIndicators.volumeRatio20.toFixed(2)),
        quoteVolume: r.quoteVolume,
        strategyArchetype: archetype,
        strategyNameAr: meta.nameAr,
        strategyNameEn: meta.nameEn,
        stageAr:
          r.preExplosion?.lifecycle.stageAr ||
          r.pumpCandidate?.stageAr ||
          r.earlyDetection.classificationAr,
        stageEn:
          r.preExplosion?.lifecycle.stageEn ||
          r.pumpCandidate?.stageEn ||
          r.earlyDetection.classification,
        estimatedSecondsRemaining: timing.estimatedSecondsRemaining,
        triggerDeadlineMs: timing.triggerDeadlineMs,
        candleCloseAtMs: timing.candleCloseAtMs,
        readinessPct: timing.readinessPct,
        remainingWindowAr: winAr.windowLabel,
        remainingWindowEn: winEn.windowLabel,
        triggerReasonAr,
        triggerReasonEn,
        convincingProofAr,
        convincingProofEn,
        verdictAction: fiveQuestions.verdictAction,
        entryPlan,
        fiveQuestions,
      } satisfies EarlyOpportunityCandidate,
    };
  });

  // Sort by quality tier first (qualified setups before watchlist), then strictly shortest countdown first
  return enriched
    .sort((a, b) => {
      if (a.tierRank !== b.tierRank) return a.tierRank - b.tierRank;
      const timeDiff =
        a.candidate.estimatedSecondsRemaining - b.candidate.estimatedSecondsRemaining;
      if (Math.abs(timeDiff) > 15) return timeDiff;
      return (
        b.candidate.readinessPct +
        b.candidate.reliabilityScore * 0.5 -
        (a.candidate.readinessPct + a.candidate.reliabilityScore * 0.5)
      );
    })
    .slice(0, limit)
    .map((x) => x.candidate);
}

function toLabSnapshot(summary: BacktestSummary): StrategyLabMetricSnapshot {
  return {
    signalCount: summary.signalCount,
    winRateAfterFeesPct: Number(summary.winRateAfterFeesPct.toFixed(1)),
    netProfitPct: Number((summary.netProfitPct ?? 0).toFixed(2)),
    profitFactor: Number((summary.profitFactor ?? 0).toFixed(2)),
    expectancyPct: Number((summary.expectancyPct ?? 0).toFixed(3)),
    maxDrawdownPct: Number(summary.maxDrawdownPct.toFixed(2)),
    inSampleWinRatePct: Number((summary.inSample?.winRatePct ?? 0).toFixed(1)),
    outOfSampleWinRatePct: Number((summary.outOfSample?.winRatePct ?? 0).toFixed(1)),
  };
}

/**
 * Phase 3: Strategy Lab
 * Compares a Baseline configuration against a Candidate Hypothesis on identical
 * zero-lookahead historical candles and enforces a strict deployment approval gate.
 */
export function runStrategyLabExperiment(params: {
  candles: Candle[];
  symbol: string;
  timeframe: Timeframe;
  strategy: BacktestStrategyId;
  hypothesisName: string;
  baselineMinScore: number;
  candidateMinScore: number;
  candidateHoldingBars: number;
  candidateSlPct?: number;
  candidateTpPct?: number;
  explosionConfig?: Partial<ExplosionConfig>;
}): StrategyLabExperiment {
  const baselineSummaryRaw = runBacktest(
    params.candles,
    {
      symbol: params.symbol,
      strategy: params.strategy,
      timeframe: params.timeframe,
      lookbackBars: params.candles.length,
      holdingBars: 8,
      feePct: 0.1,
      slippagePct: 0.05,
      minScore: params.baselineMinScore,
      useAtrStops: true,
    },
    params.explosionConfig
  );

  const candidateSummaryRaw = runBacktest(
    params.candles,
    {
      symbol: params.symbol,
      strategy: params.strategy,
      timeframe: params.timeframe,
      lookbackBars: params.candles.length,
      holdingBars: params.candidateHoldingBars,
      feePct: 0.1,
      slippagePct: 0.05,
      minScore: params.candidateMinScore,
      stopLossPct: params.candidateSlPct,
      takeProfitPct: params.candidateTpPct,
      useAtrStops: !params.candidateSlPct && !params.candidateTpPct,
    },
    params.explosionConfig
  );

  const base = toLabSnapshot(baselineSummaryRaw);
  const cand = toLabSnapshot(candidateSummaryRaw);

  const winRateDeltaPct = Number(
    (cand.winRateAfterFeesPct - base.winRateAfterFeesPct).toFixed(1)
  );
  const profitFactorDelta = Number(
    (cand.profitFactor - base.profitFactor).toFixed(2)
  );
  const expectancyDeltaPct = Number(
    (cand.expectancyPct - base.expectancyPct).toFixed(3)
  );
  const maxDrawdownDeltaPct = Number(
    (cand.maxDrawdownPct - base.maxDrawdownPct).toFixed(2)
  );

  // Strict Out-of-Sample & Safety Gate before approving any change
  const enoughSignals = cand.signalCount >= 3;
  const oosStable =
    cand.outOfSampleWinRatePct >= base.outOfSampleWinRatePct - 2 ||
    cand.outOfSampleWinRatePct >= 50;
  const positiveEdge = cand.expectancyPct > 0 && cand.netProfitPct >= base.netProfitPct - 0.5;
  const drawdownControlled = cand.maxDrawdownPct <= base.maxDrawdownPct + 2.5;
  const strictBeatBaseline =
    cand.expectancyPct >= base.expectancyPct &&
    (winRateDeltaPct >= 0 || profitFactorDelta >= 0);

  const approvedForDeploy =
    enoughSignals && oosStable && positiveEdge && drawdownControlled && strictBeatBaseline;

  let gateReasonAr = '';
  let gateReasonEn = '';
  if (!enoughSignals) {
    gateReasonAr = `مرفوض: عدد الإشارات (${cand.signalCount}) أقل من الحد الأدنى الإحصائي (3 صفقات).`;
    gateReasonEn = `Rejected: Sample size (${cand.signalCount}) below minimum threshold (3 trades).`;
  } else if (!positiveEdge || !strictBeatBaseline) {
    gateReasonAr = `مرفوض: لم يتفوق المرشح على الأساس في العائد المتوقع (${cand.expectancyPct}% مقابل ${base.expectancyPct}%).`;
    gateReasonEn = `Rejected: Candidate expectancy (${cand.expectancyPct}%) failed to beat baseline (${base.expectancyPct}%).`;
  } else if (!oosStable) {
    gateReasonAr = `مرفوض: تراجع خارج العينة OOS (${cand.outOfSampleWinRatePct}%) مما يدل على فرط التكيّف (Overfitting).`;
    gateReasonEn = `Rejected: Out-of-Sample drop (${cand.outOfSampleWinRatePct}%) indicates overfitting risk.`;
  } else if (!drawdownControlled) {
    gateReasonAr = `مرفوض: ارتفاع التراجع الأقصى (${cand.maxDrawdownPct}%) يتجاوز حد الأمان المسموح.`;
    gateReasonEn = `Rejected: Max drawdown (${cand.maxDrawdownPct}%) exceeded safety limit.`;
  } else {
    gateReasonAr = `معتمد للنشر: تحسن صافٍ (+${winRateDeltaPct}% نجاح · عائد ${cand.expectancyPct}%) مع استقرار خارج العينة (${cand.outOfSampleWinRatePct}% OOS).`;
    gateReasonEn = `Approved for deploy: Net gain (${winRateDeltaPct >= 0 ? '+' : ''}${winRateDeltaPct}% WR · Exp ${cand.expectancyPct}%) with stable OOS (${cand.outOfSampleWinRatePct}%).`;
  }

  return {
    id: `lab-${params.symbol}-${params.strategy}-${Date.now()}`,
    createdAt: Date.now(),
    symbol: params.symbol,
    timeframe: params.timeframe,
    strategy: params.strategy,
    hypothesisName: params.hypothesisName.trim() || `${params.symbol} ${params.strategy} Test`,
    lookbackBars: params.candles.length,
    baselineMinScore: params.baselineMinScore,
    candidateMinScore: params.candidateMinScore,
    candidateHoldingBars: params.candidateHoldingBars,
    candidateSlPct: params.candidateSlPct,
    candidateTpPct: params.candidateTpPct,
    baselineSummary: base,
    candidateSummary: cand,
    winRateDeltaPct,
    profitFactorDelta,
    expectancyDeltaPct,
    maxDrawdownDeltaPct,
    approvedForDeploy,
    gateReasonAr,
    gateReasonEn,
  };
}

/**
 * Phase 4: Adaptive Intelligence (Disciplined, Bounded Learning Engine)
 * Computes bounded weight and entry-threshold updates exclusively from verified
 * performance ledger evidence and Strategy Lab approvals — capped tightly to avoid
 * runaway drift or small-sample distortion.
 */
export function evaluateAdaptiveIntelligence(params: {
  ledger: QuantPerformanceLedger;
  experiments: StrategyLabExperiment[];
  currentWeights: PreExplosionWeights;
  currentMinEntryScore: number;
  prevState?: AdaptiveIntelligenceState | null;
  nowMs?: number;
}): AdaptiveIntelligenceState {
  const nowMs = params.nowMs ?? Date.now();
  const prevAudit = params.prevState?.auditTrail ?? [];
  const resolvedCount = params.ledger.resolvedRecords;
  const hasMinSample = resolvedCount >= 6;

  const findStrat = (key: string) =>
    params.ledger.strategies.find((s) => s.strategyKey === key);

  const preBrk = findStrat('preBreakout');
  const scalpExp = findStrat('scalpingExplosion');
  const earlyDet = findStrat('earlyDetection');
  const fastWhipsaws =
    params.ledger.failurePatterns.find((p) => p.key === 'fast_whipsaw_sl')
      ?.count ?? 0;

  const clamp = (v: number, min: number, max: number) =>
    Math.min(max, Math.max(min, Math.round(v)));

  const buildAdj = (opts: {
    paramKey: AdaptivePolicyAdjustment['paramKey'];
    labelAr: string;
    labelEn: string;
    baselineValue: number;
    appliedValue: number;
    rawDelta: number;
    minBound: number;
    maxBound: number;
    evidenceCount: number;
    reasonAr: string;
    reasonEn: string;
  }): AdaptivePolicyAdjustment => {
    const boundedDelta = Math.max(-4, Math.min(4, opts.rawDelta));
    const recommendedValue = clamp(
      opts.baselineValue + boundedDelta,
      opts.minBound,
      opts.maxBound
    );
    const locked = opts.evidenceCount < 4;
    return {
      id: `adj-${opts.paramKey}`,
      paramKey: opts.paramKey,
      labelAr: opts.labelAr,
      labelEn: opts.labelEn,
      baselineValue: opts.baselineValue,
      recommendedValue: locked ? opts.baselineValue : recommendedValue,
      appliedValue: opts.appliedValue,
      delta: locked ? 0 : recommendedValue - opts.appliedValue,
      minBound: opts.minBound,
      maxBound: opts.maxBound,
      evidenceCount: opts.evidenceCount,
      reasonAr: locked
        ? `مقفول أماناً (العينة ${opts.evidenceCount}/4 غير كافية لتعديل الوزن)`
        : opts.reasonAr,
      reasonEn: locked
        ? `Safety-locked (${opts.evidenceCount}/4 resolved records — insufficient evidence)`
        : opts.reasonEn,
      status: locked
        ? 'locked_insufficient_data'
        : opts.appliedValue === recommendedValue
          ? 'applied'
          : 'recommended',
    };
  };

  // Derive disciplined nudges
  const orderFlowDelta =
    scalpExp && scalpExp.resolvedCount >= 4
      ? scalpExp.winRatePct >= 62
        ? 2
        : scalpExp.winRatePct < 45
          ? -2
          : 0
      : 0;
  const squeezeDelta =
    preBrk && preBrk.resolvedCount >= 4
      ? preBrk.winRatePct >= 62
        ? 3
        : preBrk.winRatePct < 45
          ? -2
          : 0
      : 0;
  const structureDelta = fastWhipsaws >= 2 ? 2 : 0;
  const minScoreDelta =
    resolvedCount >= 6
      ? params.ledger.overallWinRatePct < 52
        ? 4
        : params.ledger.overallWinRatePct >= 72 &&
            params.ledger.overallProfitFactor >= 1.6
          ? -2
          : 0
      : 0;

  const adjustments: AdaptivePolicyAdjustment[] = [
    buildAdj({
      paramKey: 'squeeze',
      labelAr: 'وزن ضغط الانفجار (Squeeze)',
      labelEn: 'Squeeze Weight',
      baselineValue: DEFAULT_PRE_EXPLOSION_WEIGHTS.squeeze,
      appliedValue: params.currentWeights.squeeze,
      rawDelta: squeezeDelta,
      minBound: 10,
      maxBound: 30,
      evidenceCount: preBrk?.resolvedCount ?? 0,
      reasonAr:
        squeezeDelta > 0
          ? `رفع وزن الضغط +${squeezeDelta} لارتفاع نجاح إشارات ما قبل الاختراق (${preBrk?.winRatePct}%).`
          : 'أداء متوازن — لا حاجة لتغيير وزن الضغط.',
      reasonEn:
        squeezeDelta > 0
          ? `Boosted squeeze weight (+${squeezeDelta}) due to strong Pre-Breakout win rate (${preBrk?.winRatePct}%).`
          : 'Balanced performance — holding baseline squeeze weight.',
    }),
    buildAdj({
      paramKey: 'orderFlow',
      labelAr: 'وزن تدفق السيولة والشراء (Order-Flow)',
      labelEn: 'Order-Flow Weight',
      baselineValue: DEFAULT_PRE_EXPLOSION_WEIGHTS.orderFlow,
      appliedValue: params.currentWeights.orderFlow,
      rawDelta: orderFlowDelta,
      minBound: 10,
      maxBound: 30,
      evidenceCount: scalpExp?.resolvedCount ?? 0,
      reasonAr:
        orderFlowDelta > 0
          ? `تعزيز وزن السيولة +${orderFlowDelta} لدعم صفقات الانفجار السريعة (${scalpExp?.winRatePct}% نجاح).`
          : orderFlowDelta < 0
            ? 'خفض طفيف لوزن الاندفاع اللحظي لتقليل إشارات الذيل السريع.'
            : 'الوزن ضمن النطاق المثالي بناءً على السجل.',
      reasonEn:
        orderFlowDelta > 0
          ? `Raised order-flow weight (+${orderFlowDelta}) backed by ${scalpExp?.winRatePct}% explosion win rate.`
          : orderFlowDelta < 0
            ? 'Slightly reduced impulse weighting to filter wick traps.'
            : 'Weight aligned with empirical flow data.',
    }),
    buildAdj({
      paramKey: 'structure',
      labelAr: 'وزن البنية السعرية والدعوم (Structure)',
      labelEn: 'Price Structure Weight',
      baselineValue: DEFAULT_PRE_EXPLOSION_WEIGHTS.structure,
      appliedValue: params.currentWeights.structure,
      rawDelta: structureDelta,
      minBound: 8,
      maxBound: 25,
      evidenceCount: resolvedCount,
      reasonAr:
        structureDelta > 0
          ? `رفع وزن البنية +${structureDelta} لتفادي الخروج السريع بالوقف (${fastWhipsaws} حالات مسجلة).`
          : 'حماية البنية السعرية مستقرة.',
      reasonEn:
        structureDelta > 0
          ? `Increased structure weight (+${structureDelta}) after ${fastWhipsaws} fast whipsaw stops.`
          : 'Structure protection operating cleanly.',
    }),
    buildAdj({
      paramKey: 'minEntryScore',
      labelAr: 'الحد الأدنى لنقاط الدخول الآلي',
      labelEn: 'Minimum Auto-Entry Score',
      baselineValue: 72,
      appliedValue: params.currentMinEntryScore,
      rawDelta: minScoreDelta,
      minBound: 64,
      maxBound: 86,
      evidenceCount: resolvedCount,
      reasonAr:
        minScoreDelta > 0
          ? `تشديد فلتر الدخول (+${minScoreDelta} نقطة) لرفع الجودة الإجمالية بعد انخفاض النجاح إلى ${params.ledger.overallWinRatePct}%.`
          : minScoreDelta < 0
            ? `توسيع نطاق الاقتناص (-2 نقطة) نظراً لثبات نسبة النجاح (${params.ledger.overallWinRatePct}%).`
            : 'عتبة الدخول 72 متوازنة مع معدل الصفقات الحالي.',
      reasonEn:
        minScoreDelta > 0
          ? `Tightened entry gate (+${minScoreDelta}) after ${params.ledger.overallWinRatePct}% ledger win rate.`
          : minScoreDelta < 0
            ? `Relaxed entry score by 2 points given strong ${params.ledger.overallWinRatePct}% ledger win rate.`
            : 'Entry threshold (72) remains well calibrated.',
    }),
  ];

  // Learned lessons list
  const learnedLessons: AdaptiveLessonItem[] = [];
  if (!hasMinSample) {
    learnedLessons.push({
      id: 'lesson-guard-sample',
      severity: 'guard',
      titleAr: 'حماية من فرط التكيّف (Sample Guard)',
      titleEn: 'Overfitting Sample Guard Active',
      detailAr: `السجل الحالي يحتوي على ${resolvedCount} صفقات مغلقة. يشترط النظام ≥6 صفقات مغلقة قبل تعديل الأوزان أو حدود الدخول تلقائياً.`,
      detailEn: `Current ledger has ${resolvedCount} closed records. At least 6 closed outcomes are required before applying adaptive shifts.`,
      sampleCount: resolvedCount,
    });
  }

  for (const st of params.ledger.strategies.slice(0, 4)) {
    if (st.resolvedCount >= 3) {
      learnedLessons.push({
        id: `lesson-strat-${st.strategyKey}`,
        severity:
          st.healthStatus === 'strong'
            ? 'positive'
            : st.healthStatus === 'underperforming'
              ? 'caution'
              : 'guard',
        titleAr: `${st.labelAr}: ${st.winRatePct}% نجاح`,
        titleEn: `${st.labelEn}: ${st.winRatePct}% Win Rate`,
        detailAr: st.lessonAr,
        detailEn: st.lessonEn,
        sampleCount: st.resolvedCount,
      });
    }
  }

  for (const fp of params.ledger.failurePatterns.slice(0, 2)) {
    learnedLessons.push({
      id: `lesson-fail-${fp.key}`,
      severity: 'caution',
      titleAr: `نمط خسارة متكرر (${fp.count} حالات · ${fp.sharePct}%)`,
      titleEn: `Recurring Loss Cluster (${fp.count} · ${fp.sharePct}%)`,
      detailAr: `${fp.labelAr} ← الحل: ${fp.mitigationAr}`,
      detailEn: `${fp.labelEn} → Mitigation: ${fp.mitigationEn}`,
      sampleCount: fp.count,
    });
  }

  const approvedLabs = params.experiments.filter((e) => e.approvedForDeploy);
  if (approvedLabs.length > 0) {
    const latest = approvedLabs[0];
    learnedLessons.push({
      id: `lesson-lab-${latest.id}`,
      severity: 'positive',
      titleAr: `تجربة معتمدة في المختبر: ${latest.hypothesisName}`,
      titleEn: `Approved Strategy Lab Test: ${latest.hypothesisName}`,
      detailAr: latest.gateReasonAr,
      detailEn: latest.gateReasonEn,
      sampleCount: latest.candidateSummary.signalCount,
    });
  }

  if (earlyDet && earlyDet.resolvedCount === 0 && learnedLessons.length === 0) {
    learnedLessons.push({
      id: 'lesson-init',
      severity: 'guard',
      titleAr: 'بداية دورة التعلم المنضبط',
      titleEn: 'Disciplined Learning Cycle Initialized',
      detailAr: 'كل إشارة مسجلة والصفقات المفتوحة تُراقب الآن لبناء قاعدة الدروس المستفادة بموضوعية.',
      detailEn: 'All tracked signals and executed trades are continuously logged to derive objective lessons.',
      sampleCount: params.ledger.totalRecords,
    });
  }

  return {
    version: (params.prevState?.version ?? 0) + 1,
    lastEvaluatedAt: nowMs,
    lastAppliedAt: params.prevState?.lastAppliedAt ?? null,
    mode: params.prevState?.mode ?? 'bounded_supervised',
    adjustments,
    learnedLessons,
    auditTrail: prevAudit.slice(0, 25),
  };
}

export function applyAdaptiveRecommendations(params: {
  state: AdaptiveIntelligenceState;
  currentWeights: PreExplosionWeights;
  currentMinEntryScore: number;
  actor: string;
  nowMs?: number;
}): {
  nextWeights: PreExplosionWeights;
  nextMinEntryScore: number;
  nextState: AdaptiveIntelligenceState;
  appliedCount: number;
} {
  const nowMs = params.nowMs ?? Date.now();
  const nextWeights: PreExplosionWeights = { ...params.currentWeights };
  let nextMinEntryScore = params.currentMinEntryScore;
  let appliedCount = 0;

  const updatedAdjustments = params.state.adjustments.map((adj) => {
    if (adj.status === 'locked_insufficient_data') {
      return adj;
    }
    if (adj.paramKey === 'minEntryScore') {
      nextMinEntryScore = adj.recommendedValue;
    } else if (adj.paramKey in nextWeights) {
      nextWeights[adj.paramKey as keyof PreExplosionWeights] = adj.recommendedValue;
    }
    if (adj.appliedValue !== adj.recommendedValue) {
      appliedCount++;
    }
    return {
      ...adj,
      appliedValue: adj.recommendedValue,
      delta: 0,
      status: 'applied' as const,
    };
  });

  const auditEntry: AdaptiveAuditEntry = {
    id: `aud-${nowMs}`,
    timestamp: nowMs,
    action: 'apply',
    summaryAr: `تطبيق ${appliedCount} تحديث منضبط على الأوزان وحد الدخول الآلي (${nextMinEntryScore}).`,
    summaryEn: `Applied ${appliedCount} bounded adaptive adjustments (min entry score: ${nextMinEntryScore}).`,
    actor: params.actor,
  };

  return {
    nextWeights,
    nextMinEntryScore,
    appliedCount,
    nextState: {
      ...params.state,
      lastAppliedAt: nowMs,
      mode: 'bounded_supervised',
      adjustments: updatedAdjustments,
      auditTrail: [auditEntry, ...params.state.auditTrail].slice(0, 25),
    },
  };
}

export function resetAdaptiveToBaseline(params: {
  prevState?: AdaptiveIntelligenceState | null;
  actor: string;
  nowMs?: number;
}): {
  baselineWeights: PreExplosionWeights;
  baselineMinEntryScore: number;
  nextState: AdaptiveIntelligenceState;
} {
  const nowMs = params.nowMs ?? Date.now();
  const baselineWeights: PreExplosionWeights = { ...DEFAULT_PRE_EXPLOSION_WEIGHTS };
  const baselineMinEntryScore = 72;

  const auditEntry: AdaptiveAuditEntry = {
    id: `aud-reset-${nowMs}`,
    timestamp: nowMs,
    action: 'reset',
    summaryAr: 'استعادة الأوزان المؤسسية المرجعية وحد الدخول الافتراضي (72).',
    summaryEn: 'Restored baseline institutional weights and default entry score (72).',
    actor: params.actor,
  };

  const prevAudit = params.prevState?.auditTrail ?? [];
  return {
    baselineWeights,
    baselineMinEntryScore,
    nextState: {
      version: (params.prevState?.version ?? 1) + 1,
      lastEvaluatedAt: nowMs,
      lastAppliedAt: null,
      mode: 'baseline_locked',
      adjustments: (params.prevState?.adjustments ?? []).map((a) => ({
        ...a,
        appliedValue: a.baselineValue,
        delta: a.recommendedValue - a.baselineValue,
        status:
          a.status === 'locked_insufficient_data'
            ? 'locked_insufficient_data'
            : 'recommended',
      })),
      learnedLessons: params.prevState?.learnedLessons ?? [],
      auditTrail: [auditEntry, ...prevAudit].slice(0, 25),
    },
  };
}
