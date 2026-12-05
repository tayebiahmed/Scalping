import { binanceService } from './binanceService.ts';
import { platformStore } from './platformStore.ts';
import { scannerRunner } from './scannerRunner.ts';
import { storage } from './storage.ts';
import type {
  PlatformMarket,
  PlatformSignal,
  SignalEventRecord,
  SignalOutcomeRecord,
} from '../src/engine/platformTypes.ts';
import {
  deduplicateInternalAlerts,
  validateScanCandidate,
} from '../src/engine/strategyConsistency.ts';
import type {
  CenterSnapshotDto,
  DataSourceAuditItem,
  HistoricalPerformanceReport,
  HistoricalPerformanceSummaryBlock,
  InternalAlertItem,
  OverviewFunnelMetrics,
  PerformanceBreakdownRow,
  SanitizedDeliveryAuditEntry,
  StrategyCatalogEntry,
  SymbolDeepAnalysisDto,
  TimelineTransitionEntry,
  ValidatedCandidateDto,
} from '../src/engine/strategyIntelligenceTypes.ts';
import type {
  AlertLogEntry,
  BtcRegimeSnapshot,
  Candle,
  ConnectionDiagnostics,
  PaperTradePosition,
  ScannerSettings,
  SignalHistoryEntry,
  Timeframe,
  TrackedSignalRecord,
  UnifiedScanResult,
} from '../src/engine/types.ts';
import { ALL_TIMEFRAMES } from '../src/engine/types.ts';
import { analyzeOrderBookDepth, computeCvdMetrics } from '../src/engine/whales.ts';

export interface ReadOnlyAdapterDeps {
  nowMs?: number;
  period?: 'all' | '24h' | '7d' | '30d';
  results?: UnifiedScanResult[];
  btcRegime?: BtcRegimeSnapshot | null;
  settings?: ScannerSettings;
  alertLogs?: AlertLogEntry[];
  signalHistory?: SignalHistoryEntry[];
  trackedSignals?: TrackedSignalRecord[];
  paperPositions?: PaperTradePosition[];
  platformSignals?: PlatformSignal[];
  platformSignalEvents?: SignalEventRecord[];
  platformOutcomes?: SignalOutcomeRecord[];
  markets?: PlatformMarket[];
  excludedDemoCount?: number;
  minSampleSize?: number;
  connectionInfo?: ReturnType<typeof binanceService.getConnectionInfo>;
  liveTickersCount?: number;
  bookTickersCount?: number;
  cachedCandlesCount?: number;
  lastScanCompletedAt?: number | null;
  lastScanDurationMs?: number | null;
  scannerRunning?: boolean;
}

const PERIOD_WINDOW_MS: Record<'all' | '24h' | '7d' | '30d', number | null> = {
  all: null,
  '24h': 86_400_000,
  '7d': 7 * 86_400_000,
  '30d': 30 * 86_400_000,
};

interface NormalizedOutcomeRow {
  source: 'tracked_signals' | 'paper_spot_trades' | 'platform_outcomes';
  strategy: string;
  timeframe: string;
  tierOrClass: string;
  createdAt: number;
  closedAt: number | null;
  status: 'win' | 'loss' | 'open_unresolved' | 'expired_or_insufficient';
  isFalseBreakout: boolean;
  pnlPct: number | null;
  mfePct: number | null;
  maePct: number | null;
}

function summarizeOutcomeRows(
  rows: NormalizedOutcomeRow[],
  minSampleSize: number
): {
  totalSignals: number;
  closedCount: number;
  openOrUnresolvedCount: number;
  expiredOrInsufficientCount: number;
  winsCount: number;
  lossesCount: number;
  winRatePct: number | null;
  profitFactor: number | null;
  avgOutcomePct: number | null;
  falseBreakoutRatePct: number | null;
  avgTimeToOutcomeMinutes: number | null;
  avgMfePct: number | null;
  avgMaePct: number | null;
  sampleSufficient: boolean;
} {
  const closed = rows.filter((r) => r.status === 'win' || r.status === 'loss');
  const openOrUnresolvedCount = rows.filter((r) => r.status === 'open_unresolved').length;
  const expiredOrInsufficientCount = rows.filter(
    (r) => r.status === 'expired_or_insufficient'
  ).length;

  const wins = closed.filter((r) => r.status === 'win');
  const losses = closed.filter((r) => r.status === 'loss');
  const closedCount = closed.length;
  const sampleSufficient = closedCount >= minSampleSize;

  const winRatePct =
    closedCount > 0 ? Number(((wins.length / closedCount) * 100).toFixed(1)) : null;

  const pnls = closed
    .map((r) => r.pnlPct)
    .filter((v): v is number => v !== null && Number.isFinite(v));
  const avgOutcomePct =
    pnls.length > 0
      ? Number((pnls.reduce((a, b) => a + b, 0) / pnls.length).toFixed(2))
      : null;

  const grossProfit = pnls.filter((p) => p > 0).reduce((a, b) => a + b, 0);
  const grossLossAbs = Math.abs(pnls.filter((p) => p < 0).reduce((a, b) => a + b, 0));
  const profitFactor =
    closedCount === 0
      ? null
      : grossLossAbs > 0
        ? Number((grossProfit / grossLossAbs).toFixed(2))
        : grossProfit > 0
          ? Number(grossProfit.toFixed(2))
          : null;

  const falseBreakouts = closed.filter((r) => r.isFalseBreakout).length;
  const falseBreakoutRatePct =
    closedCount > 0 ? Number(((falseBreakouts / closedCount) * 100).toFixed(1)) : null;

  const durationsMin = closed
    .filter((r) => r.closedAt !== null && r.closedAt >= r.createdAt)
    .map((r) => ((r.closedAt as number) - r.createdAt) / 60_000);
  const avgTimeToOutcomeMinutes =
    durationsMin.length > 0
      ? Math.round(durationsMin.reduce((a, b) => a + b, 0) / durationsMin.length)
      : null;

  const mfes = rows
    .map((r) => r.mfePct)
    .filter((v): v is number => v !== null && Number.isFinite(v));
  const avgMfePct =
    mfes.length > 0
      ? Number((mfes.reduce((a, b) => a + b, 0) / mfes.length).toFixed(2))
      : null;

  const maes = rows
    .map((r) => r.maePct)
    .filter((v): v is number => v !== null && Number.isFinite(v));
  const avgMaePct =
    maes.length > 0
      ? Number((maes.reduce((a, b) => a + b, 0) / maes.length).toFixed(2))
      : null;

  return {
    totalSignals: rows.length,
    closedCount,
    openOrUnresolvedCount,
    expiredOrInsufficientCount,
    winsCount: wins.length,
    lossesCount: losses.length,
    winRatePct,
    profitFactor,
    avgOutcomePct,
    falseBreakoutRatePct,
    avgTimeToOutcomeMinutes,
    avgMfePct,
    avgMaePct,
    sampleSufficient,
  };
}

function groupAndSummarize(
  rows: NormalizedOutcomeRow[],
  keyFn: (r: NormalizedOutcomeRow) => { key: string; labelAr: string; labelEn: string },
  minSampleSize: number
): PerformanceBreakdownRow[] {
  const buckets = new Map<
    string,
    { labelAr: string; labelEn: string; items: NormalizedOutcomeRow[] }
  >();
  for (const r of rows) {
    const meta = keyFn(r);
    const existing = buckets.get(meta.key);
    if (existing) {
      existing.items.push(r);
    } else {
      buckets.set(meta.key, {
        labelAr: meta.labelAr,
        labelEn: meta.labelEn,
        items: [r],
      });
    }
  }

  return Array.from(buckets.entries())
    .map(([key, bucket]) => {
      const s = summarizeOutcomeRows(bucket.items, minSampleSize);
      return {
        key,
        labelAr: bucket.labelAr,
        labelEn: bucket.labelEn,
        totalSignals: s.totalSignals,
        closedCount: s.closedCount,
        openOrUnresolvedCount: s.openOrUnresolvedCount,
        winsCount: s.winsCount,
        lossesCount: s.lossesCount,
        winRatePct: s.winRatePct,
        profitFactor: s.profitFactor,
        avgOutcomePct: s.avgOutcomePct,
        falseBreakoutRatePct: s.falseBreakoutRatePct,
        avgTimeToOutcomeMinutes: s.avgTimeToOutcomeMinutes,
        avgMfePct: s.avgMfePct,
        avgMaePct: s.avgMaePct,
        sampleSufficient: s.sampleSufficient,
      };
    })
    .sort((a, b) => b.closedCount - a.closedCount || b.totalSignals - a.totalSignals);
}

const STRATEGY_LABELS_MAP: Record<string, { ar: string; en: string }> = {
  preExplosion: { ar: 'رادار الانفجار المبكر', en: 'Explosion Radar AI' },
  earlyDetection: { ar: 'الكشف المبكر المتقدم', en: 'Advanced Early Detection' },
  pumpCandidate: { ar: 'ماسح PRE-PUMP', en: 'PRE-PUMP Scanner' },
  preBreakout: { ar: 'ما قبل الاختراق', en: 'Near Breakout / Pre-Breakout' },
  momentum: { ar: 'محرك الزخم', en: 'Momentum Engine' },
  breakout: { ar: 'تأكيد الاختراق', en: 'Breakout Confirmation' },
  scalpingExplosion: { ar: 'اسكالبينج لحظي', en: 'Instant Scalping' },
  scalping: { ar: 'محرك الاسكالبينج', en: 'Scalping Engine' },
  explosion: { ar: 'ارتداد الدعم المؤسسي', en: 'Institutional Support Rebound' },
  mtf: { ar: 'توافق الأطر المتعددة', en: 'Multi-Timeframe Engine' },
};

export function buildHistoricalPerformanceReport(params: {
  trackedSignals: TrackedSignalRecord[];
  paperPositions: PaperTradePosition[];
  platformOutcomes: SignalOutcomeRecord[];
  excludedDemoCount: number;
  minSampleSize: number;
  period: 'all' | '24h' | '7d' | '30d';
  nowMs?: number;
}): HistoricalPerformanceReport {
  const nowMs = params.nowMs ?? Date.now();
  const cutoffOffset = PERIOD_WINDOW_MS[params.period];
  const minTs = cutoffOffset !== null ? nowMs - cutoffOffset : 0;
  const minSample = Math.max(3, params.minSampleSize);

  const normalized: NormalizedOutcomeRow[] = [];

  for (const sig of params.trackedSignals) {
    if (sig.createdAt < minTs) continue;
    const isWin =
      Boolean(sig.tp1HitAt) ||
      sig.status === 'tp1_hit' ||
      sig.status === 'tp2_hit' ||
      sig.status === 'tp3_hit';
    const isLoss = sig.status === 'sl_hit';

    let pnlPct: number | null = Number.isFinite(sig.currentPnlPct) ? sig.currentPnlPct : null;
    if (sig.status === 'tp3_hit' && sig.entryPrice > 0) {
      pnlPct = Number((((sig.tp3 - sig.entryPrice) / sig.entryPrice) * 100).toFixed(2));
    } else if (sig.status === 'tp2_hit' && sig.entryPrice > 0) {
      pnlPct = Number((((sig.tp2 - sig.entryPrice) / sig.entryPrice) * 100).toFixed(2));
    } else if (sig.status === 'tp1_hit' && sig.entryPrice > 0) {
      pnlPct = Number((((sig.tp1 - sig.entryPrice) / sig.entryPrice) * 100).toFixed(2));
    } else if (sig.status === 'sl_hit' && sig.entryPrice > 0 && sig.stopLoss > 0) {
      pnlPct = Number((((sig.stopLoss - sig.entryPrice) / sig.entryPrice) * 100).toFixed(2));
    }

    const maePct =
      sig.entryPrice > 0 && sig.lowestPrice > 0
        ? Number((((sig.lowestPrice - sig.entryPrice) / sig.entryPrice) * 100).toFixed(2))
        : null;

    normalized.push({
      source: 'tracked_signals',
      strategy: sig.strategy,
      timeframe: sig.timeframe,
      tierOrClass: sig.score >= 75 ? 'High Score (>=75)' : sig.score >= 60 ? 'Mid Score (60-74)' : 'Low (<60)',
      createdAt: sig.createdAt,
      closedAt: sig.closedAt ?? (isWin ? sig.tp1HitAt ?? sig.updatedAt : isLoss ? sig.slHitAt ?? sig.updatedAt : null),
      status: isWin ? 'win' : isLoss ? 'loss' : 'open_unresolved',
      isFalseBreakout: isLoss && sig.maxGainPct > 0.4,
      pnlPct,
      mfePct: Number.isFinite(sig.maxGainPct) ? sig.maxGainPct : null,
      maePct,
    });
  }

  for (const pos of params.paperPositions) {
    if (pos.openedAt < minTs) continue;
    const isClosed =
      pos.status === 'closed_tp3' ||
      pos.status === 'closed_sl' ||
      pos.status === 'closed_breakeven' ||
      pos.status === 'closed_manual';
    const isWin = isClosed && pos.netPnlUsd > 0;
    const isLoss = isClosed && pos.netPnlUsd < 0;

    normalized.push({
      source: 'paper_spot_trades',
      strategy: pos.stageAtEntry || 'scalping',
      timeframe: pos.timeframe,
      tierOrClass: pos.executionMode === 'live_binance' ? 'Live Spot' : 'Paper Spot',
      createdAt: pos.openedAt,
      closedAt: pos.closedAt ?? null,
      status: isWin ? 'win' : isLoss ? 'loss' : 'open_unresolved',
      isFalseBreakout: pos.status === 'closed_sl' && pos.tp1Hit,
      pnlPct: Number.isFinite(pos.netPnlPct) ? pos.netPnlPct : null,
      mfePct: null,
      maePct: null,
    });
  }

  for (const out of params.platformOutcomes) {
    if (out.isDemo || out.createdAt < minTs) continue;
    let status: NormalizedOutcomeRow['status'] = 'open_unresolved';
    if (out.evaluationStatus === 'completed') {
      status = out.success === true ? 'win' : 'loss';
    } else if (out.evaluationStatus === 'insufficient_data') {
      status = 'expired_or_insufficient';
    }

    normalized.push({
      source: 'platform_outcomes',
      strategy: out.strategyId,
      timeframe: out.timeframe,
      tierOrClass: 'Platform Curated',
      createdAt: out.createdAt,
      closedAt: out.evaluatedAt ?? null,
      status,
      isFalseBreakout: status === 'loss' && (out.maxFavorableMovePct ?? 0) > 0.4,
      pnlPct: out.finalReturnPct ?? null,
      mfePct: out.maxFavorableMovePct,
      maePct: out.maxAdverseMovePct,
    });
  }

  const buildSourceBlock = (
    sourceName: HistoricalPerformanceSummaryBlock['sourceName'],
    labelAr: string,
    labelEn: string,
    subset: NormalizedOutcomeRow[]
  ): HistoricalPerformanceSummaryBlock => {
    const s = summarizeOutcomeRows(subset, minSample);
    return {
      sourceName,
      labelAr,
      labelEn,
      totalHistoricalSignals: s.totalSignals,
      closedOutcomesCount: s.closedCount,
      openUnresolvedCount: s.openOrUnresolvedCount,
      insufficientOrExpiredCount: s.expiredOrInsufficientCount,
      winRatePct: s.winRatePct,
      profitFactor: s.profitFactor,
      avgOutcomePct: s.avgOutcomePct,
      falseBreakoutRatePct: s.falseBreakoutRatePct,
      avgTimeToOutcomeMinutes: s.avgTimeToOutcomeMinutes,
      avgMfePct: s.avgMfePct,
      avgMaePct: s.avgMaePct,
      sampleSufficient: s.sampleSufficient,
      minRequiredSample: minSample,
    };
  };

  const trackedRows = normalized.filter((r) => r.source === 'tracked_signals');
  const paperRows = normalized.filter((r) => r.source === 'paper_spot_trades');
  const platformRows = normalized.filter((r) => r.source === 'platform_outcomes');

  const bySource: HistoricalPerformanceSummaryBlock[] = [
    buildSourceBlock(
      'tracked_signals',
      'إشارات الماسح والتليجرام المتتبعة (Tracked Signals)',
      'Tracked Scanner & Telegram Signals',
      trackedRows
    ),
    buildSourceBlock(
      'paper_spot_trades',
      'صفقات المحاكاة والتنفيذ الفوري (Paper / Spot Portfolio)',
      'Simulated & Spot Executed Positions',
      paperRows
    ),
    buildSourceBlock(
      'platform_outcomes',
      'سجل نتائج المنصة غير التجريبية (Platform Outcomes)',
      'Platform Curated Real Outcomes',
      platformRows
    ),
    buildSourceBlock(
      'combined_resolved',
      'الإجمالي المجمع (الحساب فقط على السجلات المغلقة)',
      'Combined Ledger (Win Rate Strictly on Closed Outcomes)',
      normalized
    ),
  ];

  const byStrategy = groupAndSummarize(
    normalized,
    (r) => {
      const m = STRATEGY_LABELS_MAP[r.strategy];
      return {
        key: r.strategy,
        labelAr: m ? m.ar : r.strategy,
        labelEn: m ? m.en : r.strategy,
      };
    },
    minSample
  );

  const byTimeframe = groupAndSummarize(
    normalized,
    (r) => ({
      key: r.timeframe,
      labelAr: `إطار ${r.timeframe}`,
      labelEn: `${r.timeframe} Timeframe`,
    }),
    minSample
  );

  const byTierOrClass = groupAndSummarize(
    normalized,
    (r) => ({
      key: r.tierOrClass,
      labelAr: r.tierOrClass,
      labelEn: r.tierOrClass,
    }),
    minSample
  );

  const bySignalAge = groupAndSummarize(
    normalized,
    (r) => {
      const ageHrs = (nowMs - r.createdAt) / 3_600_000;
      if (ageHrs <= 24) {
        return { key: '0_24h', labelAr: 'آخر 24 ساعة', labelEn: 'Last 24h' };
      }
      if (ageHrs <= 168) {
        return { key: '1_7d', labelAr: 'من يوم إلى 7 أيام', labelEn: '1 - 7 days ago' };
      }
      return { key: 'gt_7d', labelAr: 'أقدم من 7 أيام', labelEn: 'Older than 7 days' };
    },
    minSample
  );

  return {
    minSampleSize: minSample,
    selectedPeriod: params.period,
    excludedDemoCount: params.excludedDemoCount,
    methodologyNoteAr:
      'يُحتسب معدل النجاح فقط على الصفقات والإشارات المغلقة فعلياً مع تضمين الخاسرة والفاشلة ومنتهية الصلاحية بالكامل لمنع تحيز البقاء (Survivorship Bias)، وفصل بيانات المحاكاة عن الإشارات المتتبعة، واستبعاد السجلات التجريبية (Demo).',
    methodologyNoteEn:
      'Win rate is calculated strictly on closed/resolved outcomes (never incomplete trades). Failed, SL-hit, and expired records are preserved to prevent survivorship bias; simulated trades remain separated from tracked signals, and Demo rows are excluded.',
    bySource,
    byStrategy,
    byTimeframe,
    byTierOrClass,
    bySignalAge,
    discoveryComparisonLeaderboard: byStrategy.filter((s) => s.totalSignals > 0),
  };
}

function buildStrategyCatalog(params: {
  results: UnifiedScanResult[];
  settings: ScannerSettings;
  performance: HistoricalPerformanceReport;
  lastScanAt: number | null;
}): StrategyCatalogEntry[] {
  const { results, settings, performance, lastScanAt } = params;
  const statsByKey = new Map(performance.byStrategy.map((row) => [row.key, row]));

  const avgScore = (extractor: (r: UnifiedScanResult) => number | null | undefined): number | null => {
    const vals = results
      .map(extractor)
      .filter((v): v is number => typeof v === 'number' && Number.isFinite(v));
    if (!vals.length) return null;
    return Number((vals.reduce((a, b) => a + b, 0) / vals.length).toFixed(1));
  };

  const countActive = (pred: (r: UnifiedScanResult) => boolean): number =>
    results.filter(pred).length;

  const toHist = (key: string): StrategyCatalogEntry['historicalStats'] => {
    const s = statsByKey.get(key);
    if (!s) return null;
    return {
      totalSignals: s.totalSignals,
      closedCount: s.closedCount,
      winRatePct: s.winRatePct,
      sampleSufficient: s.sampleSufficient,
    };
  };

  const hasPreExplosion = results.some((r) => Boolean(r.preExplosion));
  const hasPump = results.some((r) => Boolean(r.pumpCandidate));
  const hasBook = results.some((r) => r.ignition?.orderbookBuyPct !== null);
  const hasWallTracking = results.some((r) => Boolean(r.preExplosion?.orderFlow?.wallTracking));

  const catalog: StrategyCatalogEntry[] = [
    // A. EARLY DISCOVERY
    {
      id: 'pumpCandidate',
      groupId: 'A_EARLY_DISCOVERY',
      groupNameAr: 'أ. الاكتشاف المبكر',
      groupNameEn: 'A. Early Discovery',
      name: 'PRE-PUMP Scanner',
      nameAr: 'ماسح ما قبل الانفجار (PRE-PUMP Scanner)',
      sourceFile: 'src/engine/strategies.ts',
      sourceSymbol: 'evaluatePumpCandidate',
      beginnerExplanationAr:
        'يرصد العملات ذات الانضغاط السعري وتراكم الحجم قبل تحركها الكبير، ويحذر إذا كانت العملة قد ارتفعت مسبقاً (Already Extended).',
      beginnerExplanationEn:
        'Scans for pre-move volatility compression and stealth volume accumulation before expansion while flagging already-extended moves.',
      supportedMarketType: 'Binance Spot USDT',
      actualTimeframes: [settings.timeframes.earlyDetection],
      status: results.length === 0 ? 'partial_data' : hasPump ? 'active' : 'partial_data',
      latestAvgScore: avgScore((r) => r.pumpCandidate?.score),
      activeCandidatesCount: countActive(
        (r) => (r.pumpCandidate?.score ?? 0) >= 60 && !r.pumpCandidate?.alreadyExtended
      ),
      lastUpdatedAt: lastScanAt,
      dataAvailabilityStatus: hasPump ? 'available' : results.length > 0 ? 'partial' : 'unavailable',
      availabilityNoteAr: hasPump
        ? 'متاح ضمن مخرجات الفحص؛ آفاق 1M/2M/1Y اليومية اختيارية وقد لا تتوفر لكل العملات.'
        : 'بانتظار إكمال دورة الفحص الحالية.',
      availabilityNoteEn: hasPump
        ? 'Available in scan output; optional 1M/2M/1Y daily outlook bars may be absent on some pairs.'
        : 'Waiting for scan results.',
      historicalStats: toHist('pumpCandidate'),
    },
    {
      id: 'earlyDetection',
      groupId: 'A_EARLY_DISCOVERY',
      groupNameEn: 'A. Early Discovery',
      groupNameAr: 'أ. الاكتشاف المبكر',
      name: 'Advanced Early Detection',
      nameAr: 'الكشف المبكر المتقدم (Advanced Early Detection)',
      sourceFile: 'src/engine/strategies.ts',
      sourceSymbol: 'evaluateEarlyDetection',
      beginnerExplanationAr:
        'يفحص تقارب الأسعار قرب المقاومة مع ضغط بولينجر وتحسن الزخم، ويقارن الإطار الأساسي مع إطار التأكيد لتفادي الإشارات الوهمية.',
      beginnerExplanationEn:
        'Evaluates resistance proximity, Bollinger squeeze, and early momentum while cross-checking the confirmation timeframe.',
      supportedMarketType: 'Binance Spot USDT',
      actualTimeframes: [settings.timeframes.earlyDetection, settings.timeframes.earlyConfirm],
      status: settings.enabledStrategies.earlyDetection ? 'active' : 'disabled_in_settings',
      latestAvgScore: avgScore((r) => r.earlyDetection?.score),
      activeCandidatesCount: countActive((r) => (r.earlyDetection?.score ?? 0) >= 60),
      lastUpdatedAt: lastScanAt,
      dataAvailabilityStatus: results.length > 0 ? 'available' : 'unavailable',
      availabilityNoteAr: 'متصل بمخرجات الفحص الكامل على الشموع المغلقة.',
      availabilityNoteEn: 'Connected to closed-candle scanner evaluations.',
      historicalStats: toHist('earlyDetection'),
    },
    {
      id: 'earlyWatchStage',
      groupId: 'A_EARLY_DISCOVERY',
      groupNameAr: 'أ. الاكتشاف المبكر',
      groupNameEn: 'A. Early Discovery',
      name: 'Early Watch (Stage Output)',
      nameAr: 'مراقبة مبكرة (Early Watch Stage)',
      sourceFile: 'src/engine/strategies.ts',
      sourceSymbol: "evaluateEarlyDetection -> classification === 'Early Watch'",
      beginnerExplanationAr:
        'أول مرحلة مراقبة عندما يبدأ الهدوء والتراكم دون اختراق مؤكد بعد — مناسبة للمراقبة الصبورة وليس للدخول الاندفاعي.',
      beginnerExplanationEn:
        'Initial observation classification emitted by Advanced Early Detection before breakout confirmation.',
      supportedMarketType: 'Binance Spot USDT',
      actualTimeframes: [settings.timeframes.earlyDetection],
      status: settings.enabledStrategies.earlyDetection ? 'active' : 'disabled_in_settings',
      latestAvgScore: avgScore((r) =>
        r.earlyDetection?.classification === 'Early Watch' ? r.earlyDetection.score : null
      ),
      activeCandidatesCount: countActive((r) => r.earlyDetection?.classification === 'Early Watch'),
      lastUpdatedAt: lastScanAt,
      dataAvailabilityStatus: results.length > 0 ? 'available' : 'unavailable',
      availabilityNoteAr: 'مرحلة فرعية داخل محرك الكشف المبكر.',
      availabilityNoteEn: 'Classification stage produced inside evaluateEarlyDetection.',
      historicalStats: toHist('earlyDetection'),
    },

    // B. PRE-BREAKOUT & EXPLOSION
    {
      id: 'preExplosion',
      groupId: 'B_PRE_BREAKOUT_EXPLOSION',
      groupNameAr: 'ب. ما قبل الاختراق والانفجار',
      groupNameEn: 'B. Pre-Breakout & Explosion',
      name: 'Explosion Radar AI (Pre-Explosion Engine)',
      nameAr: 'رادار ما قبل الانفجار (Explosion Radar AI)',
      sourceFile: 'src/engine/preExplosion.ts',
      sourceSymbol: 'evaluatePreExplosionEngine',
      beginnerExplanationAr:
        'محرك تجميعي يدمج التراكم المؤسسي، انضغاط التقلب، تدفق السيولة (CVD)، كنس السيولة، والدايفرجنس قبل الانطلاق الفعلي.',
      beginnerExplanationEn:
        'Composite pre-move engine weighting accumulation, squeeze compression, CVD order flow, liquidity sweeps, and divergence.',
      supportedMarketType: 'Binance Spot USDT',
      actualTimeframes: [settings.timeframes.earlyDetection, settings.timeframes.mtfConfirm],
      status: hasPreExplosion ? 'active' : results.length > 0 ? 'partial_data' : 'partial_data',
      latestAvgScore: avgScore((r) => r.preExplosion?.preExplosionScore),
      activeCandidatesCount: countActive((r) => (r.preExplosion?.preExplosionScore ?? 0) >= 60),
      lastUpdatedAt: lastScanAt,
      dataAvailabilityStatus: hasPreExplosion ? 'available' : 'partial',
      availabilityNoteAr: hasPreExplosion
        ? 'متاح مع أوزان المكونات؛ قد تفتقر بعض الرموز لبيانات L2 العميقة فتُترك فارغة.'
        : 'يعمل فقط على الرموز التي تكتمل لها بيانات ما قبل الانفجار.',
      availabilityNoteEn: hasPreExplosion
        ? 'Available with weighted pillars; missing L2 depth fields remain explicitly N/A.'
        : 'Available only on symbols completing deep pre-explosion scan.',
      historicalStats: toHist('preExplosion'),
    },
    {
      id: 'compressionDetection',
      groupId: 'B_PRE_BREAKOUT_EXPLOSION',
      groupNameAr: 'ب. ما قبل الاختراق والانفجار',
      groupNameEn: 'B. Pre-Breakout & Explosion',
      name: 'Compression Detection (BB / Keltner Squeeze)',
      nameAr: 'كشف الانضغاط السعري (Compression Detection)',
      sourceFile: 'src/engine/preExplosion.ts',
      sourceSymbol: 'analyzeVolatilitySqueeze',
      beginnerExplanationAr:
        'يقيس ضيق نطاق التذبذب مقارنة بتاريخ العملة؛ الانضغاط الطويل قد يسبق توسعاً قوياً لكنه لا يحدد الاتجاه بمفرده.',
      beginnerExplanationEn:
        'Detects Bollinger vs Keltner compression percentiles and filters out dead/illiquid flat markets.',
      supportedMarketType: 'Binance Spot USDT',
      actualTimeframes: [settings.timeframes.preBreakout],
      status: settings.enabledStrategies.preBreakout ? 'active' : 'disabled_in_settings',
      latestAvgScore: avgScore((r) => r.preExplosion?.squeeze?.squeezeScore),
      activeCandidatesCount: countActive((r) => Boolean(r.preExplosion?.squeeze?.isSqueezeOn)),
      lastUpdatedAt: lastScanAt,
      dataAvailabilityStatus: hasPreExplosion ? 'available' : results.length > 0 ? 'partial' : 'unavailable',
      availabilityNoteAr: 'يعتمد على نسب Bollinger و Keltner على الشموع المغلقة.',
      availabilityNoteEn: 'Derived from Bollinger Band percentile and Keltner width.',
      historicalStats: null,
    },
    {
      id: 'preBreakout',
      groupId: 'B_PRE_BREAKOUT_EXPLOSION',
      groupNameAr: 'ب. ما قبل الاختراق والانفجار',
      groupNameEn: 'B. Pre-Breakout & Explosion',
      name: 'Near Breakout',
      nameAr: 'قرب الاختراق (Near Breakout)',
      sourceFile: 'src/engine/strategies.ts',
      sourceSymbol: 'evaluatePreBreakout',
      beginnerExplanationAr:
        'يرصد السعر عندما يقترب كثيراً من سقف المقاومة مع تقارب المتوسطات وارتفاع حجم التداول استعداداً للاختبار.',
      beginnerExplanationEn:
        'Flags tight price proximity below resistance with tightening MAs and rising volume prior to breakout test.',
      supportedMarketType: 'Binance Spot USDT',
      actualTimeframes: [settings.timeframes.preBreakout],
      status: settings.enabledStrategies.preBreakout ? 'active' : 'disabled_in_settings',
      latestAvgScore: avgScore((r) => r.preBreakout?.score),
      activeCandidatesCount: countActive(
        (r) =>
          r.preBreakout?.phase === 'near_breakout' ||
          r.earlyDetection?.classification === 'Near Breakout'
      ),
      lastUpdatedAt: lastScanAt,
      dataAvailabilityStatus: results.length > 0 ? 'available' : 'unavailable',
      availabilityNoteAr: 'متصل بمخرجات المحرك بدون تعديل.',
      availabilityNoteEn: 'Live read from evaluatePreBreakout.',
      historicalStats: toHist('preBreakout'),
    },
    {
      id: 'accumulationDetection',
      groupId: 'B_PRE_BREAKOUT_EXPLOSION',
      groupNameAr: 'ب. ما قبل الاختراق والانفجار',
      groupNameEn: 'B. Pre-Breakout & Explosion',
      name: 'Accumulation Detection',
      nameAr: 'كشف التجميع الصامت (Accumulation Detection)',
      sourceFile: 'src/engine/preExplosion.ts',
      sourceSymbol: 'analyzeAccumulation',
      beginnerExplanationAr:
        'يبحث عن قيعان صاعدة وهدوء سعري بالتزامن مع تحسن تدريجي في نسبة الشراء الفوري (Taker Buy) قبل الانطلاق.',
      beginnerExplanationEn:
        'Measures higher lows, controlled volatility range contraction, and improving taker buy absorption.',
      supportedMarketType: 'Binance Spot USDT',
      actualTimeframes: [settings.timeframes.earlyDetection],
      status: hasPreExplosion ? 'active' : 'partial_data',
      latestAvgScore: avgScore((r) => r.preExplosion?.accumulation?.accumulationScore),
      activeCandidatesCount: countActive(
        (r) => r.preExplosion?.accumulation?.regime === 'accumulation'
      ),
      lastUpdatedAt: lastScanAt,
      dataAvailabilityStatus: hasPreExplosion ? 'available' : 'partial',
      availabilityNoteAr: 'يعرض نظام التجميع مقابل التصريف أو الحياد دون افتراض اتجاه مضمون.',
      availabilityNoteEn: 'Separates accumulation vs distribution vs neutral regimes.',
      historicalStats: null,
    },

    // C. MOMENTUM & BREAKOUT
    {
      id: 'momentum',
      groupId: 'C_MOMENTUM_BREAKOUT',
      groupNameAr: 'ج. الزخم والاختراق',
      groupNameEn: 'C. Momentum & Breakout',
      name: 'Momentum',
      nameAr: 'محرك الزخم (Momentum)',
      sourceFile: 'src/engine/strategies.ts',
      sourceSymbol: 'evaluateMomentum',
      beginnerExplanationAr:
        'يقيس قوة تسارع السعر فوق المتوسطات المتحركة وزخم RSI/MACD مقارنة بمتوسط التداول.',
      beginnerExplanationEn:
        'Tracks directional trend acceleration above EMAs with MACD/RSI and relative volume confirmation.',
      supportedMarketType: 'Binance Spot USDT',
      actualTimeframes: [settings.timeframes.momentum],
      status: settings.enabledStrategies.momentum ? 'active' : 'disabled_in_settings',
      latestAvgScore: avgScore((r) => r.momentum?.score),
      activeCandidatesCount: countActive((r) => (r.momentum?.score ?? 0) >= 65),
      lastUpdatedAt: lastScanAt,
      dataAvailabilityStatus: results.length > 0 ? 'available' : 'unavailable',
      availabilityNoteAr: 'متوفر على كل العملات المفحوصة.',
      availabilityNoteEn: 'Available across all scanned pairs.',
      historicalStats: toHist('momentum'),
    },
    {
      id: 'breakoutConfirmed',
      groupId: 'C_MOMENTUM_BREAKOUT',
      groupNameAr: 'ج. الزخم والاختراق',
      groupNameEn: 'C. Momentum & Breakout',
      name: 'Confirmed Momentum Breakout & Breakout Confirmation',
      nameAr: 'تأكيد الاختراق والزخم (Breakout Confirmation)',
      sourceFile: 'src/engine/strategies.ts',
      sourceSymbol: 'evaluateBreakout',
      beginnerExplanationAr:
        'لا يعتبر الاختراق مؤكداً إلا بإغلاق شمعة أعلى المقاومة مع حجم تداول داعم، ويميز بوضوح بين الاختبار والتأكيد والكسر الكاذب.',
      beginnerExplanationEn:
        'Requires closed-candle resistance breakout plus supporting volume; explicitly flags false-breakout risk.',
      supportedMarketType: 'Binance Spot USDT',
      actualTimeframes: [settings.timeframes.breakout],
      status: settings.enabledStrategies.breakout ? 'active' : 'disabled_in_settings',
      latestAvgScore: avgScore((r) => r.breakout?.score),
      activeCandidatesCount: countActive(
        (r) =>
          r.breakout?.phase === 'breakout_confirmed' ||
          r.earlyDetection?.confirmationStatus === 'confirmed'
      ),
      lastUpdatedAt: lastScanAt,
      dataAvailabilityStatus: results.length > 0 ? 'available' : 'unavailable',
      availabilityNoteAr: 'يعكس حالة التأكيد الأصلية دون ترقية أي إشارة معلقة.',
      availabilityNoteEn: 'Reflects source confirmation strictly without promoting pending setups.',
      historicalStats: toHist('breakout'),
    },

    // D. SCALPING
    {
      id: 'scalpingExplosion',
      groupId: 'D_SCALPING',
      groupNameAr: 'د. المضاربة السريعة (Scalping)',
      groupNameEn: 'D. Scalping',
      name: 'Instant Scalping (In-Explosion Engine)',
      nameAr: 'اسكالبينج لحظي (Instant Scalping)',
      sourceFile: 'src/engine/strategies.ts',
      sourceSymbol: 'evaluateScalpingExplosion',
      beginnerExplanationAr:
        'يرصد الاندفاع اللحظي السريع مقارنة بـ ATR والبعد عن VWAP، ويحذر فوراً عند التمدد الزائد (Overextended Exhaustion).',
      beginnerExplanationEn:
        'Detects short-horizon ATR impulse bursts and VWAP expansion while flagging overextended chasing risk.',
      supportedMarketType: 'Binance Spot USDT',
      actualTimeframes: [settings.timeframes.scalping],
      status: settings.enabledStrategies.scalpingExplosion ? 'active' : 'disabled_in_settings',
      latestAvgScore: avgScore((r) => r.scalpingExplosion?.score),
      activeCandidatesCount: countActive((r) => (r.scalpingExplosion?.score ?? 0) >= 65),
      lastUpdatedAt: lastScanAt,
      dataAvailabilityStatus: results.length > 0 ? 'available' : 'unavailable',
      availabilityNoteAr: 'مناسب لمتابعة الحركة اللحظية قصيرة الأمد مع مخاطر تقلب أعلى.',
      availabilityNoteEn: 'Short-horizon impulse tracker; sensitive to slippage and stale feeds.',
      historicalStats: toHist('scalpingExplosion'),
    },
    {
      id: 'scalping',
      groupId: 'D_SCALPING',
      groupNameAr: 'د. المضاربة السريعة (Scalping)',
      groupNameEn: 'D. Scalping',
      name: 'Scalping Engine',
      nameAr: 'محرك الاسكالبينج (Scalping Engine)',
      sourceFile: 'src/engine/strategies.ts',
      sourceSymbol: 'evaluateScalping',
      beginnerExplanationAr:
        'يقيّم نقاط الدخول السريعة على الأطر القصيرة (3m / 5m / 15m) مع التمركز قرب المتوسطات والسيولة.',
      beginnerExplanationEn:
        'Evaluates structured short-timeframe scalping conditions on closed 3m/5m/15m candles.',
      supportedMarketType: 'Binance Spot USDT',
      actualTimeframes: ['3m', '5m', '15m'],
      status: settings.enabledStrategies.scalping ? 'active' : 'disabled_in_settings',
      latestAvgScore: avgScore((r) => r.scalping?.score),
      activeCandidatesCount: countActive((r) => (r.scalping?.score ?? 0) >= 65),
      lastUpdatedAt: lastScanAt,
      dataAvailabilityStatus: results.length > 0 ? 'available' : 'unavailable',
      availabilityNoteAr: 'متصل بمخرجات الشموع المغلقة.',
      availabilityNoteEn: 'Connected to closed-candle scalping evaluations.',
      historicalStats: toHist('scalping'),
    },

    // E. REBOUND
    {
      id: 'explosion',
      groupId: 'E_REBOUND',
      groupNameAr: 'هـ. الارتداد من الدعوم',
      groupNameEn: 'E. Rebound',
      name: 'Institutional Support Rebound',
      nameAr: 'ارتداد الدعم المؤسسي (Support Rebound)',
      sourceFile: 'src/engine/strategies.ts',
      sourceSymbol: 'evaluateExplosion',
      beginnerExplanationAr:
        'يبحث عن حالات التشبع البيعي والارتداد قرب الدعوم الرئيسية مع تحسن حجم التداول دون مطاردة القمم.',
      beginnerExplanationEn:
        'Identifies oversold support bounces backed by RSI/StochRSI recovery and volume uptick.',
      supportedMarketType: 'Binance Spot USDT',
      actualTimeframes: [settings.timeframes.explosion],
      status: settings.enabledStrategies.explosion ? 'active' : 'disabled_in_settings',
      latestAvgScore: avgScore((r) => r.explosion?.score),
      activeCandidatesCount: countActive((r) => (r.explosion?.score ?? 0) >= 65),
      lastUpdatedAt: lastScanAt,
      dataAvailabilityStatus: results.length > 0 ? 'available' : 'unavailable',
      availabilityNoteAr: 'متصل بإعدادات explosionConfig الحالية.',
      availabilityNoteEn: 'Uses configured explosionConfig timeframe & thresholds.',
      historicalStats: toHist('explosion'),
    },

    // F. LIQUIDITY & ORDER FLOW
    {
      id: 'whaleOrderFlow',
      groupId: 'F_LIQUIDITY_ORDERFLOW',
      groupNameAr: 'و. السيولة وتدفق الأوامر',
      groupNameEn: 'F. Liquidity & Order Flow',
      name: 'Whale Liquidity Intelligence & CVD / Taker / Order Book',
      nameAr: 'ذكاء سيولة الحيتان، CVD، Taker، ودفتر الأوامر',
      sourceFile: 'src/engine/whales.ts',
      sourceSymbol: 'computeOrderFlowIntelligence + computeCvdMetrics + analyzeOrderBookDepth',
      beginnerExplanationAr:
        'يفرق بين حجم التداول العام وبين الشراء الحقيقي الصافي عبر صافي تدفق المشترين (CVD) ونسبة المشترين الفوريين (Taker Buy%) وعمق الدفتر.',
      beginnerExplanationEn:
        'Measures net aggressive buying delta (CVD), taker buy ratio, multi-level bid/ask imbalance, and liquidity wall persistence.',
      supportedMarketType: 'Binance Spot USDT (Klines + BookTicker + L2 Depth)',
      actualTimeframes: [settings.timeframes.earlyDetection],
      status: hasBook ? 'active' : 'on_demand_only',
      latestAvgScore: avgScore((r) => r.preExplosion?.orderFlow?.orderFlowScore),
      activeCandidatesCount: countActive(
        (r) => (r.preExplosion?.orderFlow?.orderFlowScore ?? 0) >= 60
      ),
      lastUpdatedAt: lastScanAt,
      dataAvailabilityStatus: hasWallTracking ? 'available' : hasBook ? 'partial' : 'on_demand',
      availabilityNoteAr:
        'جدران L2 التفصيلية (Top Bid/Ask Walls) تُجلب عند الطلب في صفحة تحليل العملة دون كتابة لقطات.',
      availabilityNoteEn:
        'L2 bid/ask wall levels are inspected on-demand per symbol (read-only) when not in bulk scan cache.',
      historicalStats: null,
    },

    // G. AGGREGATED OPPORTUNITY ANALYSIS
    {
      id: 'aggregatedOpportunity',
      groupId: 'G_AGGREGATED_OPPORTUNITY',
      groupNameAr: 'ز. التحليل التجميعي وترتيب الفرص',
      groupNameEn: 'G. Aggregated Opportunity Analysis',
      name: 'Multi-Engine Ranking & Opportunity Intelligence Center',
      nameAr: 'مركز التحليل التجميعي وتوافق الاستراتيجيات + سياق BTC',
      sourceFile: 'src/engine/scoring.ts + src/engine/btcGuard.ts + src/engine/scalpingAuto.ts',
      sourceSymbol: 'computeUnifiedScore + computeSignalReliability + evaluateBtcRegimeGuard + extractTopStrategyOpportunities',
      beginnerExplanationAr:
        'يجمع درجات جميع المحركات، يخصم نقاط العقوبات عند المخاطر أو تعارض الأطر الزمنية، ويقارن حالة البيتكوين العامة قبل عرض الفرص.',
      beginnerExplanationEn:
        'Combines base strategy scores, MTF alignment, penalties, reliability gating, and BTC Regime Guard into ranked opportunities.',
      supportedMarketType: 'Binance Spot USDT',
      actualTimeframes: [settings.timeframes.mtfPrimary, settings.timeframes.mtfConfirm],
      status: 'active',
      latestAvgScore: avgScore((r) => r.totalScore),
      activeCandidatesCount: countActive((r) => r.totalScore >= 65),
      lastUpdatedAt: lastScanAt,
      dataAvailabilityStatus: results.length > 0 ? 'available' : 'unavailable',
      availabilityNoteAr: 'متاح لجميع الرموز المفحوصة ولا يعدّل أي أوزان أو درجات أصلية.',
      availabilityNoteEn: 'Available across scanned universe; original scores preserved untouched.',
      historicalStats: null,
    },
  ];

  return catalog;
}

function buildInternalAlerts(params: {
  candidates: ValidatedCandidateDto[];
  timelineTransitions: TimelineTransitionEntry[];
  dataSources: DataSourceAuditItem[];
  performance: HistoricalPerformanceReport;
  nowMs: number;
}): InternalAlertItem[] {
  const alerts: InternalAlertItem[] = [];
  const { candidates, timelineTransitions, dataSources, performance, nowMs } = params;

  for (const c of candidates) {
    if (c.lifecycleStage === 'early_watch' || c.lifecycleStage === 'accumulation_compression') {
      if (c.tier === 'A' || c.tier === 'B') {
        alerts.push({
          id: `alt-early-${c.symbol}`,
          dedupKey: `new_early_candidate:${c.symbol}`,
          category: 'new_early_candidate',
          severity: 'info',
          symbol: c.symbol,
          strategyId: c.primaryEngineId,
          timestamp: c.updatedAt ?? nowMs,
          titleAr: `مرشح مبكر جديد: ${c.symbol}`,
          titleEn: `New Early Candidate: ${c.symbol}`,
          messageAr: `اكتشف عبر ${c.primaryEngineNameAr} بدرجة ${c.originalScore ?? '—'} (تصنيف ${c.tier}).`,
          messageEn: `Detected via ${c.primaryEngineNameEn} (score ${c.originalScore ?? 'N/A'}, tier ${c.tier}).`,
        });
      }
    }

    if (c.originalConfirmed || c.lifecycleStage === 'confirmed_breakout') {
      alerts.push({
        id: `alt-conf-${c.symbol}`,
        dedupKey: `confirmed_breakout:${c.symbol}`,
        category: 'confirmed_breakout',
        severity: 'info',
        symbol: c.symbol,
        strategyId: c.primaryEngineId,
        timestamp: c.confirmationTimestamp ?? c.updatedAt ?? nowMs,
        titleAr: `اختراق مؤكد من المحرك الأصلي: ${c.symbol}`,
        titleEn: `Source-Confirmed Breakout: ${c.symbol}`,
        messageAr: `أكد المحرك الاختراق على إطار ${c.timeframe} عند سعر ${c.price ?? '—'}.`,
        messageEn: `Source engine confirmed breakout on ${c.timeframe} around ${c.price ?? 'N/A'}.`,
      });
    }

    if (c.lifecycleStage === 'failed_breakout') {
      alerts.push({
        id: `alt-fail-${c.symbol}`,
        dedupKey: `failed_breakout:${c.symbol}`,
        category: 'failed_breakout',
        severity: 'critical',
        symbol: c.symbol,
        strategyId: c.primaryEngineId,
        timestamp: c.updatedAt ?? nowMs,
        titleAr: `كسر فاشل: ${c.symbol}`,
        titleEn: `Failed Breakout: ${c.symbol}`,
        messageAr: `رصد المحرك فشلاً في الثبات فوق المقاومة أو تراجعاً حاداً.`,
        messageEn: `Source engine flagged failed breakout hold or sharp rejection.`,
      });
    }

    if (c.lifecycleStage === 'high_volatility_risk' || (c.indicators.atrPct ?? 0) >= 6.5) {
      alerts.push({
        id: `alt-vol-${c.symbol}`,
        dedupKey: `high_volatility:${c.symbol}`,
        category: 'high_volatility',
        severity: 'warning',
        symbol: c.symbol,
        strategyId: c.primaryEngineId,
        timestamp: c.updatedAt ?? nowMs,
        titleAr: `تحذير تقلب مرتفع: ${c.symbol}`,
        titleEn: `High Volatility Warning: ${c.symbol}`,
        messageAr: `نسبة ATR تبلغ ${c.indicators.atrPct ?? '—'}% — احتمالية الانزلاق والكسر الكاذب مرتفعة.`,
        messageEn: `ATR% is ${c.indicators.atrPct ?? 'N/A'}% — elevated whipsaw and false-breakout risk.`,
      });
    }

    if (c.indicators.unusualVolume) {
      const contradicted = c.consistencyChecks.some(
        (chk) => chk.code === 'UNUSUAL_VOLUME_WEAK_CONFIRMATION'
      );
      alerts.push({
        id: `alt-uvol-${c.symbol}`,
        dedupKey: `unusual_volume_detected:${c.symbol}`,
        category: 'unusual_volume_detected',
        severity: contradicted ? 'warning' : 'info',
        symbol: c.symbol,
        strategyId: 'whaleOrderFlow',
        timestamp: c.updatedAt ?? nowMs,
        titleAr: contradicted
          ? `حجم غير اعتيادي بدون تأكيد شراء صافٍ: ${c.symbol}`
          : `رصد حجم تداول غير اعتيادي: ${c.symbol}`,
        titleEn: contradicted
          ? `Unusual Volume With Weak Confirmation: ${c.symbol}`
          : `Unusual Volume Detected: ${c.symbol}`,
        messageAr: contradicted
          ? `الحجم مرتفع (${c.indicators.volumeRatio20 ?? '—'}x) لكن CVD أو Taker Buy لا يؤكد سيطرة المشترين بالكامل.`
          : `ارتفع الحجم بمقدار ${c.indicators.volumeRatio20 ?? '—'}x مع تدفق شراء فوري ${c.indicators.takerBuyPct ?? '—'}%.`,
        messageEn: contradicted
          ? `Volume surged (${c.indicators.volumeRatio20 ?? 'N/A'}x) while CVD/taker buy lacks clean buyer dominance.`
          : `Volume surged ${c.indicators.volumeRatio20 ?? 'N/A'}x with ${c.indicators.takerBuyPct ?? 'N/A'}% taker buy.`,
        contradictionFlag: contradicted,
      });
    }

    for (const chk of c.consistencyChecks) {
      if (chk.code === 'STALE_SIGNAL') {
        alerts.push({
          id: `alt-stale-${c.symbol}`,
          dedupKey: `stale_signal:${c.symbol}`,
          category: 'stale_signal',
          severity: 'warning',
          symbol: c.symbol,
          strategyId: c.primaryEngineId,
          timestamp: c.updatedAt ?? nowMs,
          titleAr: `بيانات قديمة: ${c.symbol}`,
          titleEn: `Stale Signal: ${c.symbol}`,
          messageAr: chk.detailAr,
          messageEn: chk.detailEn,
        });
      } else if (chk.code === 'EXPIRED_SIGNAL') {
        alerts.push({
          id: `alt-exp-${c.symbol}`,
          dedupKey: `expired_signal:${c.symbol}`,
          category: 'expired_signal',
          severity: 'warning',
          symbol: c.symbol,
          strategyId: c.primaryEngineId,
          timestamp: c.updatedAt ?? nowMs,
          titleAr: `إشارة منتهية الصلاحية: ${c.symbol}`,
          titleEn: `Expired Signal: ${c.symbol}`,
          messageAr: chk.detailAr,
          messageEn: chk.detailEn,
        });
      } else if (chk.code === 'ENGINE_DISAGREEMENT' || chk.code === 'MTF_CONFLICT') {
        alerts.push({
          id: `alt-dis-${c.symbol}-${chk.code}`,
          dedupKey: `strategy_disagreement:${c.symbol}:${chk.code}`,
          category: 'strategy_disagreement',
          severity: 'warning',
          symbol: c.symbol,
          strategyId: c.primaryEngineId,
          timestamp: c.updatedAt ?? nowMs,
          titleAr: `تعارض استراتيجيات أو أطر: ${c.symbol}`,
          titleEn: `Strategy / Timeframe Disagreement: ${c.symbol}`,
          messageAr: chk.detailAr,
          messageEn: chk.detailEn,
        });
      } else if (
        chk.code === 'INVALID_SL_ORDER' ||
        chk.code === 'INVALID_TP_ORDER' ||
        chk.code === 'MISSING_REFERENCE_LEVELS' ||
        chk.code === 'RR_MISMATCH'
      ) {
        alerts.push({
          id: `alt-lvl-${c.symbol}-${chk.code}`,
          dedupKey: `inconsistent_levels:${c.symbol}:${chk.code}`,
          category: 'inconsistent_levels',
          severity: chk.severity,
          symbol: c.symbol,
          strategyId: c.primaryEngineId,
          timestamp: c.updatedAt ?? nowMs,
          titleAr: `تناقض مستويات في ${c.symbol}: ${chk.titleAr}`,
          titleEn: `Level Consistency Flag (${c.symbol}): ${chk.titleEn}`,
          messageAr: chk.detailAr,
          messageEn: chk.detailEn,
        });
      } else if (
        chk.code === 'SPOOF_RISK_DETECTED' ||
        chk.code === 'SUSPICIOUS_ORDERBOOK_IMBALANCE' ||
        (chk.code === 'NON_SPOT_ELIGIBLE' && c.spotEligibility === 'low_liquidity')
      ) {
        alerts.push({
          id: `alt-liq-${c.symbol}-${chk.code}`,
          dedupKey: `liquidity_deterioration:${c.symbol}:${chk.code}`,
          category: 'liquidity_deterioration',
          severity: chk.severity,
          symbol: c.symbol,
          strategyId: 'whaleOrderFlow',
          timestamp: c.updatedAt ?? nowMs,
          titleAr: `ملاحظة سيولة / دفتر أوامر: ${c.symbol}`,
          titleEn: `Liquidity / Order Book Flag: ${c.symbol}`,
          messageAr: chk.detailAr,
          messageEn: chk.detailEn,
        });
      }
    }
  }

  for (const tr of timelineTransitions.slice(0, 12)) {
    alerts.push({
      id: `alt-tr-${tr.id}`,
      dedupKey: `lifecycle_transition:${tr.symbol}:${tr.status}`,
      category: 'lifecycle_transition',
      severity: 'info',
      symbol: tr.symbol,
      strategyId: tr.strategy,
      timestamp: tr.timestamp,
      titleAr: `انتقال حالة ${tr.symbol}: ${tr.status}`,
      titleEn: `Lifecycle Transition ${tr.symbol}: ${tr.status}`,
      messageAr: `انتقل من (${tr.previousStatus || 'بداية'}) إلى (${tr.status}) على ${tr.timeframe}.`,
      messageEn: `Moved from (${tr.previousStatus || 'initial'}) to (${tr.status}) on ${tr.timeframe}.`,
    });
  }

  for (const ds of dataSources) {
    if (ds.status === 'unavailable' || ds.status === 'degraded') {
      alerts.push({
        id: `alt-ds-${ds.id}`,
        dedupKey: `unavailable_data_source:${ds.id}`,
        category: 'unavailable_data_source',
        severity: ds.status === 'unavailable' ? 'critical' : 'warning',
        symbol: null,
        strategyId: null,
        timestamp: ds.lastUpdatedAt ?? nowMs,
        titleAr: `حالة مصدر بيانات (${ds.nameAr}): ${ds.status === 'unavailable' ? 'غير متاح' : 'متأخر'}`,
        titleEn: `Data Source (${ds.nameEn}): ${ds.status}`,
        messageAr: ds.noteAr,
        messageEn: ds.noteEn,
      });
    }
  }

  const combinedPerf = performance.bySource.find((s) => s.sourceName === 'combined_resolved');
  if (combinedPerf) {
    alerts.push({
      id: `alt-perf-summary`,
      dedupKey: `historical_performance_update:${combinedPerf.closedOutcomesCount}:${combinedPerf.totalHistoricalSignals}`,
      category: 'historical_performance_update',
      severity: 'info',
      symbol: null,
      strategyId: null,
      timestamp: nowMs,
      titleAr: combinedPerf.sampleSufficient
        ? `تحديث سجل الأداء: ${combinedPerf.closedOutcomesCount} نتيجة مغلقة`
        : `تحديث الأداء التاريخي (عينة غير كافية بعد: ${combinedPerf.closedOutcomesCount}/${combinedPerf.minRequiredSample})`,
      titleEn: combinedPerf.sampleSufficient
        ? `Performance Ledger Updated: ${combinedPerf.closedOutcomesCount} Closed Outcomes`
        : `Performance Ledger Update (Insufficient Sample: ${combinedPerf.closedOutcomesCount}/${combinedPerf.minRequiredSample})`,
      messageAr: `إجمالي السجلات غير التجريبية: ${combinedPerf.totalHistoricalSignals} (مغلق: ${combinedPerf.closedOutcomesCount}، مفتوح/معلق: ${combinedPerf.openUnresolvedCount}).`,
      messageEn: `Non-demo total records: ${combinedPerf.totalHistoricalSignals} (closed: ${combinedPerf.closedOutcomesCount}, unresolved: ${combinedPerf.openUnresolvedCount}).`,
    });
  }

  return deduplicateInternalAlerts(alerts);
}

export function buildCenterSnapshot(deps?: ReadOnlyAdapterDeps): CenterSnapshotDto {
  const nowMs = deps?.nowMs ?? Date.now();
  const period = deps?.period ?? 'all';
  const rawResults = deps?.results ?? scannerRunner.getResults();
  const btcRegime = deps?.btcRegime !== undefined ? deps.btcRegime : scannerRunner.getBtcRegime();
  const settings = deps?.settings ?? storage.getSettings();
  const alertLogs = deps?.alertLogs ?? storage.getAlertLogs();
  const signalHistory = deps?.signalHistory ?? storage.getSignalHistory();
  const trackedSignals = deps?.trackedSignals ?? storage.getTrackedSignals();

  const portfolio = platformStore.getPaperPortfolio();
  const paperPositions = deps?.paperPositions ?? portfolio.positions;

  const platformSignals =
    deps?.platformSignals ?? platformStore.listSignals({ isDemo: false });
  const demoSignalsCount =
    deps?.excludedDemoCount ?? platformStore.listSignals({ isDemo: true }).length;
  const platformOutcomes =
    deps?.platformOutcomes ?? platformStore.listRealOutcomes();
  const markets = deps?.markets ?? platformStore.listMarkets();
  const minSampleSize =
    deps?.minSampleSize ??
    platformStore.getPlatformSettings().minSampleSizeForComparison ??
    5;

  const rawBackupEvents =
    deps?.platformSignalEvents ?? platformStore.exportSanitizedBackup().signalEvents;
  const realSignalIds = new Set(platformSignals.map((s) => s.id));
  const realPlatformEvents = rawBackupEvents.filter(
    (e) =>
      realSignalIds.has(e.signalId) &&
      !(e.eventData as { isDemo?: boolean } | undefined)?.isDemo
  );

  const marketBySymbol = new Map(markets.map((m) => [m.symbol.toUpperCase(), m]));

  // Validate candidates in display-only layer (never mutating rawResults!)
  const candidates = rawResults
    .map((r) =>
      validateScanCandidate(r, {
        nowMs,
        marketRecord: marketBySymbol.get(r.symbol.toUpperCase()) ?? null,
      })
    )
    .sort((a, b) => {
      const tierRank = { A: 0, B: 1, C: 2, REJECT: 3 };
      if (tierRank[a.tier] !== tierRank[b.tier]) return tierRank[a.tier] - tierRank[b.tier];
      return (b.originalScore ?? 0) - (a.originalScore ?? 0);
    });

  // Historical performance
  const historicalPerformance = buildHistoricalPerformanceReport({
    trackedSignals,
    paperPositions,
    platformOutcomes,
    excludedDemoCount: demoSignalsCount,
    minSampleSize,
    period,
    nowMs,
  });

  // Strategy catalog
  const conn = deps?.connectionInfo ?? binanceService.getConnectionInfo();
  const progress = scannerRunner.getProgress();
  const lastScanCompletedAt =
    deps?.lastScanCompletedAt !== undefined
      ? deps.lastScanCompletedAt
      : progress.lastCompletedAt;
  const lastScanDurationMs =
    deps?.lastScanDurationMs !== undefined
      ? deps.lastScanDurationMs
      : progress.lastDurationMs;

  const strategyCatalog = buildStrategyCatalog({
    results: rawResults,
    settings,
    performance: historicalPerformance,
    lastScanAt: lastScanCompletedAt,
  });

  // Clean separation: Timeline Transitions vs Delivery Audit
  const timelineTransitions: TimelineTransitionEntry[] = [
    ...signalHistory.map((h) => ({
      id: h.id,
      timestamp: h.timestamp,
      symbol: h.symbol,
      strategy: h.strategy,
      timeframe: h.timeframe,
      previousStatus: h.previousStatus ?? null,
      status: h.status,
      score: Number.isFinite(h.score) ? h.score : null,
      price: Number.isFinite(h.price) ? h.price : null,
      source: 'scanner_history' as const,
    })),
    ...realPlatformEvents.map((e) => {
      const sig = platformSignals.find((s) => s.id === e.signalId);
      return {
        id: e.id,
        timestamp: e.createdAt,
        symbol: sig?.symbol || e.signalId,
        strategy: sig?.strategyId || 'platform',
        timeframe: sig?.timeframe || '—',
        previousStatus: e.previousStatus ?? null,
        status: e.newStatus ?? e.eventType,
        score: sig?.score ?? null,
        price: sig?.entryPrice ?? null,
        source: 'platform_signal_event' as const,
      };
    }),
  ].sort((a, b) => b.timestamp - a.timestamp);

  // Zero tokens / chat IDs / recipient PII exposed!
  const deliveryAudit: SanitizedDeliveryAuditEntry[] = alertLogs
    .map((l) => {
      let deliveryOutcome: SanitizedDeliveryAuditEntry['deliveryOutcome'] = 'created_pending';
      if (l.telegramSent) deliveryOutcome = 'delivered';
      else if (l.deduplicated) deliveryOutcome = 'deduplicated';
      else if (l.rateLimited) deliveryOutcome = 'suppressed_rate_limit';
      else if (l.errorMessage) deliveryOutcome = 'failed';
      return {
        id: l.id,
        timestamp: l.timestamp,
        symbol: l.symbol,
        strategy: l.strategy,
        timeframe: l.timeframe,
        alertType: l.alertType,
        score: l.score,
        price: l.price,
        deliveryOutcome,
        errorReason: l.errorMessage ? String(l.errorMessage).slice(0, 140) : null,
        reasonSummary: l.reasonSummary,
      };
    })
    .sort((a, b) => b.timestamp - a.timestamp);

  const liveTickersCount =
    deps?.liveTickersCount ?? binanceService.getLiveTickersSnapshot().length;
  const bookTickersCount =
    deps?.bookTickersCount ?? (binanceService.getCachedBookTickers()?.size ?? 0);
  const cachedCandlesCount =
    deps?.cachedCandlesCount ?? scannerRunner.getCachedCandleEntries().length;

  const dataSources: DataSourceAuditItem[] = [
    {
      id: 'scanner_results',
      nameAr: 'نتائج محرك الفحص الموحد (ScannerRunner)',
      nameEn: 'Unified Scanner Engine Output',
      sourcePath: 'server/scannerRunner.ts -> getResults()',
      status: rawResults.length > 0 ? (conn.dataFresh ? 'connected' : 'degraded') : 'unavailable',
      lastUpdatedAt: lastScanCompletedAt,
      latencyOrAgeMs: lastScanCompletedAt ? Math.max(0, nowMs - lastScanCompletedAt) : null,
      recordCount: rawResults.length,
      availableFields: [
        'totalScore',
        'earlyDetection',
        'preBreakout',
        'momentum',
        'scalping',
        'scalpingExplosion',
        'breakout',
        'explosion',
        'mtf',
        'ignition',
        'referenceLevels',
      ],
      unavailableOrMissingFields: [
        ...(rawResults.some((r) => !r.preExplosion) ? ['preExplosion (partial symbols)'] : []),
        ...(rawResults.some((r) => !r.investmentOutlook) ? ['investmentOutlook (1M/2M/1Y optional)'] : []),
      ],
      noteAr:
        rawResults.length > 0
          ? `يعرض ${rawResults.length} عملة مفحوصة دون أي تعديل على الدرجات الأصلية.`
          : 'لا توجد نتائج فحص مخزنة بعد — شغّل الفحص أو انتظر الدورة المجدولة.',
      noteEn:
        rawResults.length > 0
          ? `Serving ${rawResults.length} scanned pairs with untouched original engine scores.`
          : 'No scan results cached yet — run a scan or wait for scheduler.',
    },
    {
      id: 'binance_market_feed',
      nameAr: 'تغذية أسعار بينانس الفورية (WS / REST)',
      nameEn: 'Binance Spot Market Feed (WS / REST)',
      sourcePath: 'server/binanceService.ts -> getConnectionInfo() & getLiveTickersSnapshot()',
      status: conn.binanceWsConnected || conn.binanceRestConnected ? (conn.dataFresh ? 'connected' : 'degraded') : 'unavailable',
      lastUpdatedAt: conn.lastTickerUpdateAt,
      latencyOrAgeMs: conn.dataLatencyMs,
      recordCount: liveTickersCount,
      availableFields: ['lastPrice', 'priceChangePercent', 'quoteVolume', 'bestBid', 'bestAsk', 'spreadPct'],
      unavailableOrMissingFields: bookTickersCount === 0 ? ['bookTickerSnapshot'] : [],
      noteAr: `الوضع: ${conn.wsMode} · عدد التذاكر الحية: ${liveTickersCount}.`,
      noteEn: `Mode: ${conn.wsMode} · Cached live tickers: ${liveTickersCount}.`,
    },
    {
      id: 'order_book_depth_l2',
      nameAr: 'عمق دفتر الأوامر وجدران السيولة (L2 Depth)',
      nameEn: 'Order Book L2 Depth & Liquidity Walls',
      sourcePath: 'server/binanceService.ts -> fetchDepthSafe() + whales.ts (trackSnapshot: false)',
      status: 'on_demand',
      lastUpdatedAt: lastScanCompletedAt,
      latencyOrAgeMs: null,
      recordCount: bookTickersCount,
      availableFields: ['spreadPct', 'orderbookBuyPct (top-of-book)', 'on-demand topBidWalls/topAskWalls'],
      unavailableOrMissingFields: [
        'bulk topBidWalls / topAskWalls (fetched read-only per symbol on Opportunity Analysis)',
      ],
      noteAr:
        'في الجدول العام يتوفر أفضل عرض/طلب فقط، بينما تُفحص جدران L2 العميقة عند فتح تفاصيل العملة دون تعديل أي لقطات.',
      noteEn:
        'Bulk view uses top-of-book imbalance; deep L2 walls load read-only per symbol without writing persistence snapshots.',
    },
    {
      id: 'candle_cache',
      nameAr: 'ذاكرة الشموع المغلقة (Closed Candles)',
      nameEn: 'Closed Candles Cache',
      sourcePath: 'server/scannerRunner.ts -> getCachedCandleEntries()',
      status: cachedCandlesCount > 0 ? 'connected' : 'on_demand',
      lastUpdatedAt: lastScanCompletedAt,
      latencyOrAgeMs: null,
      recordCount: cachedCandlesCount,
      availableFields: ['openTime', 'closeTime', 'ohlcv', 'quoteVol', 'tradesCount', 'takerBuyVol'],
      unavailableOrMissingFields: cachedCandlesCount === 0 ? ['bulk candle cache'] : [],
      noteAr: 'كل الشموع غير المغلقة مستبعدة لحماية الإشارات من إعادة الرسم.',
      noteEn: 'Open intrabar candles excluded to prevent signal repainting.',
    },
    {
      id: 'tracked_and_alerts_store',
      nameAr: 'سجل التتبع وسجلات التنبيه (Storage Read-Only)',
      nameEn: 'Tracked Signals, History & Alert Delivery Logs',
      sourcePath: 'server/storage.ts -> getTrackedSignals() / getSignalHistory() / getAlertLogs()',
      status: 'connected',
      lastUpdatedAt:
        trackedSignals[0]?.updatedAt ?? alertLogs[0]?.timestamp ?? signalHistory[0]?.timestamp ?? null,
      latencyOrAgeMs: null,
      recordCount: trackedSignals.length + alertLogs.length + signalHistory.length,
      availableFields: ['trackedSignals', 'signalHistory', 'sanitizedAlertLogs'],
      unavailableOrMissingFields: ['telegramBotToken (redacted)', 'chatId (redacted)'],
      noteAr: 'يتم حجب مفاتيح التليجرام ومعرفات الدردشة تماماً على طبقة العرض.',
      noteEn: 'Bot tokens and recipient chat IDs are strictly redacted from this read-only API.',
    },
    {
      id: 'platform_real_outcomes',
      nameAr: 'سجل المنصة الحقيقي (غير التجريبي)',
      nameEn: 'Platform Non-Demo Signals & Outcomes',
      sourcePath: 'server/platformStore.ts -> listSignals({ isDemo: false }) & listRealOutcomes()',
      status: 'connected',
      lastUpdatedAt: platformSignals[0]?.detectedAt ?? platformOutcomes[0]?.createdAt ?? null,
      latencyOrAgeMs: null,
      recordCount: platformSignals.length + platformOutcomes.length,
      availableFields: ['realSignals', 'realOutcomes', 'marketMetadata'],
      unavailableOrMissingFields: [`demoSignals (${demoSignalsCount} excluded strictly)`],
      noteAr: `يتم استبعاد ${demoSignalsCount} إشارة تجريبية (Demo) بشكل كامل.`,
      noteEn: `${demoSignalsCount} demo signals strictly excluded from analysis and metrics.`,
    },
  ];

  // Overview funnel metrics
  const tierCounts: OverviewFunnelMetrics['tierCounts'] = { A: 0, B: 0, C: 0, REJECT: 0 };
  const lifecycleCounts: OverviewFunnelMetrics['lifecycleCounts'] = {
    early_watch: 0,
    accumulation_compression: 0,
    momentum_building: 0,
    near_breakout: 0,
    confirmed_breakout: 0,
    failed_breakout: 0,
    expired_signal: 0,
    high_volatility_risk: 0,
  };
  for (const c of candidates) {
    tierCounts[c.tier] += 1;
    lifecycleCounts[c.lifecycleStage] += 1;
  }

  const staleCount = candidates.filter((c) => c.freshnessStatus === 'stale').length;
  let dataFreshnessStatus: OverviewFunnelMetrics['dataFreshnessStatus'] = 'empty';
  if (candidates.length > 0) {
    if (staleCount === candidates.length || !conn.dataFresh) {
      dataFreshnessStatus = staleCount > candidates.length / 2 ? 'stale' : 'aging';
    } else if (staleCount > 0) {
      dataFreshnessStatus = 'aging';
    } else {
      dataFreshnessStatus = 'fresh';
    }
  }

  const overview: OverviewFunnelMetrics = {
    monitoredUniverseCount: Math.max(liveTickersCount, markets.length, rawResults.length),
    activeScanPairLimit: settings.pairLimit,
    discoveredCandidatesCount: candidates.length,
    qualifiedCandidatesCount: candidates.filter((c) => (c.originalScore ?? 0) >= 65 && c.tier !== 'REJECT').length,
    displayedNonRejectCount: candidates.filter((c) => c.tier !== 'REJECT').length,
    tierCounts,
    lifecycleCounts,
    earlyStageCount:
      lifecycleCounts.early_watch +
      lifecycleCounts.accumulation_compression +
      lifecycleCounts.momentum_building +
      lifecycleCounts.near_breakout,
    awaitingConfirmationCount:
      lifecycleCounts.momentum_building + lifecycleCounts.near_breakout,
    confirmedCount: lifecycleCounts.confirmed_breakout,
    failedOrExpiredCount:
      lifecycleCounts.failed_breakout + lifecycleCounts.expired_signal,
    highRiskOrConflictingCount: candidates.filter(
      (c) =>
        c.lifecycleStage === 'high_volatility_risk' ||
        c.hasCriticalDiscrepancy ||
        c.hasWarningDiscrepancy
    ).length,
    activeStrategiesCount: strategyCatalog.filter((s) => s.status === 'active').length,
    totalCatalogStrategiesCount: strategyCatalog.length,
    dataFreshnessStatus,
    lastSyncAt: nowMs,
    lastScanCompletedAt,
    lastTickerUpdateAt: conn.lastTickerUpdateAt,
    wsMode: conn.wsMode,
    definitions: [
      {
        key: 'monitoredUniverseCount',
        labelAr: 'الكون المراقب (Monitored Universe)',
        labelEn: 'Monitored Universe',
        meaningAr: 'إجمالي أزواج USDT المتوفرة في تغذية السوق أو سجل الأسواق قبل التصفية.',
        meaningEn: 'Total USDT Spot pairs tracked in market feed / platform catalog.',
      },
      {
        key: 'discoveredCandidatesCount',
        labelAr: 'العملات المكتشفة (Discovered)',
        labelEn: 'Discovered Candidates',
        meaningAr: 'عدد العملات التي مرّت فعلياً عبر محركات الفحص في الدورة الحالية.',
        meaningEn: 'Pairs evaluated across engines in the current scan output.',
      },
      {
        key: 'qualifiedCandidatesCount',
        labelAr: 'المرشحات المؤهلة (Qualified)',
        labelEn: 'Qualified Candidates',
        meaningAr: 'العملات التي سجلت 65+ في التقييم الأصلي واجتازت فحص الصلاحية دون REJECT.',
        meaningEn: 'Non-rejected pairs scoring >= 65 on the original scoring gate.',
      },
      {
        key: 'confirmedCount',
        labelAr: 'المؤكدة أصلياً (Confirmed)',
        labelEn: 'Source-Confirmed',
        meaningAr: 'عملات أكدها المحرك الأصلي فقط (Breakout Confirmed) ولا تشمل إشارات الانتظار.',
        meaningEn: 'Strictly pairs confirmed by the original engine; pending setups are excluded.',
      },
    ],
  };

  const alerts = buildInternalAlerts({
    candidates,
    timelineTransitions,
    dataSources,
    performance: historicalPerformance,
    nowMs,
  });

  const unavailableSourcesSummary = dataSources
    .flatMap((ds) => ds.unavailableOrMissingFields)
    .filter((v, i, arr) => arr.indexOf(v) === i);

  return {
    generatedAt: nowMs,
    readOnlyEnforced: true,
    btcRegime,
    overview,
    candidates,
    strategyCatalog,
    timelineTransitions: timelineTransitions.slice(0, 120),
    deliveryAudit: deliveryAudit.slice(0, 120),
    alerts: alerts.slice(0, 120),
    historicalPerformance,
    dataSources,
    unavailableSourcesSummary,
  };
}

export async function buildSymbolDeepAnalysis(
  rawSymbol: string,
  requestedTimeframe?: string
): Promise<SymbolDeepAnalysisDto | null> {
  const symbol = rawSymbol.trim().toUpperCase();
  const snapshot = buildCenterSnapshot();
  const candidate = snapshot.candidates.find((c) => c.symbol === symbol);
  if (!candidate) return null;

  const tf: Timeframe =
    requestedTimeframe && (ALL_TIMEFRAMES as readonly string[]).includes(requestedTimeframe)
      ? (requestedTimeframe as Timeframe)
      : (ALL_TIMEFRAMES as readonly string[]).includes(String(candidate.timeframe))
        ? (candidate.timeframe as Timeframe)
        : '1h';

  let recentCandles: Candle[] = [];
  let candlesSource: SymbolDeepAnalysisDto['candlesSource'] = 'unavailable';

  const cachedPrimary = scannerRunner.getSymbolCandles(symbol, 'primary');
  const cachedScalp = scannerRunner.getSymbolCandles(symbol, 'scalp');
  if (tf === '3m' || tf === '5m' || tf === '15m') {
    if (cachedScalp && cachedScalp.length >= 25) {
      recentCandles = cachedScalp.slice(-90);
      candlesSource = 'scanner_cache';
    }
  } else if (cachedPrimary && cachedPrimary.length >= 25) {
    recentCandles = cachedPrimary.slice(-90);
    candlesSource = 'scanner_cache';
  }

  if (recentCandles.length === 0) {
    try {
      const klines = await binanceService.getClosedKlines(symbol, tf, 90);
      if (klines.length > 0) {
        recentCandles = klines.slice(-90);
        candlesSource = 'binance_rest_readonly';
      }
    } catch {
      candlesSource = 'unavailable';
    }
  }

  const cvdSnapshot = recentCandles.length >= 10 ? computeCvdMetrics(recentCandles) : null;

  let orderBookWalls: SymbolDeepAnalysisDto['orderBookWalls'] = null;
  let orderBookSource: SymbolDeepAnalysisDto['orderBookSource'] = 'unavailable';
  const spotPrice = candidate.price;
  if (spotPrice && spotPrice > 0) {
    const depth = await binanceService.fetchDepthSafe(symbol, 50);
    if (depth) {
      // Strictly non-mutating: trackSnapshot: false ensures zero writes to persistence memory!
      orderBookWalls = analyzeOrderBookDepth(symbol, spotPrice, depth.bids, depth.asks, {
        trackSnapshot: false,
      });
      orderBookSource = 'binance_depth_readonly';
    }
  }

  return {
    generatedAt: Date.now(),
    readOnlyEnforced: true,
    candidate,
    btcRegime: snapshot.btcRegime,
    recentCandles,
    candlesSource,
    candlesTimeframe: tf,
    cvdSnapshot,
    orderBookWalls,
    orderBookSource,
    symbolTransitions: snapshot.timelineTransitions.filter((t) => t.symbol === symbol),
    symbolDeliveries: snapshot.deliveryAudit.filter((d) => d.symbol === symbol),
    symbolAlerts: snapshot.alerts.filter((a) => a.symbol === symbol),
  };
}
