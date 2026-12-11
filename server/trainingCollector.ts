import fs from 'fs';
import os from 'os';
import path from 'path';
import { isPaperPositionOpen } from '../src/engine/paperTrading.ts';
import type {
  AuditLogEntry,
  PlatformSignal,
  SignalOutcomeRecord,
} from '../src/engine/platformTypes.ts';
import {
  inferStrategyKeyFromStage,
  STRATEGY_META_MAP,
} from '../src/engine/quantIntelligence.ts';
import type {
  TrainingAppliedLogEntry,
  TrainingEnvironment,
  TrainingExitReason,
  TrainingLossCategory,
  TrainingRecord,
  TrainingSource,
} from '../src/engine/trainingTypes.ts';
import type {
  BtcRegimeSnapshot,
  PaperTradePosition,
  TrackedSignalRecord,
  UnifiedScanResult,
} from '../src/engine/types.ts';

export interface TrainingStorePersistedData {
  schemaVersion: 1;
  records: TrainingRecord[];
  appliedRecommendations: TrainingAppliedLogEntry[];
  lastSyncAt: number | null;
}

export interface TrainingCollectionInputs {
  paperPositions?: PaperTradePosition[];
  trackedSignals?: TrackedSignalRecord[];
  platformSignals?: PlatformSignal[];
  platformOutcomes?: SignalOutcomeRecord[];
  auditLogs?: AuditLogEntry[];
  scanResultsSnapshot?: UnifiedScanResult[];
  btcRegime?: BtcRegimeSnapshot | null;
  isBinanceTestnet?: boolean;
  nowMs?: number;
}

const DEFAULT_TRAINING_DB_FILE = process.env.VERCEL
  ? path.join(os.tmpdir(), 'scalpingdz-data', 'strategy-training-records.json')
  : path.resolve(process.cwd(), 'data', 'strategy-training-records.json');

const EXTRA_STRATEGY_LABELS: Record<string, { labelAr: string; labelEn: string }> = {
  pumpCandidate: {
    labelAr: 'ماسح ما قبل البامب',
    labelEn: 'Pre-Pump Scanner',
  },
  whaleWall: {
    labelAr: 'تحليل الحيتان وـ CVD',
    labelEn: 'Whale Walls & CVD',
  },
  pinnedScalp: {
    labelAr: 'سكالبينغ مثبت يدوي',
    labelEn: 'Pinned Scalp',
  },
  manualTrade: {
    labelAr: 'صفقة يدوية',
    labelEn: 'Manual Trade',
  },
};

function resolveStrategyLabels(strategyKey: string): { labelAr: string; labelEn: string } {
  return (
    STRATEGY_META_MAP[strategyKey] ||
    EXTRA_STRATEGY_LABELS[strategyKey] || {
      labelAr: strategyKey || 'غير مصنف',
      labelEn: strategyKey || 'Unclassified',
    }
  );
}

function classifySourceFromText(
  rawText: string | undefined,
  fallback: TrainingSource
): TrainingSource {
  const s = (rawText || '').toUpperCase();
  if (s.includes('PINNED')) return 'scalping_pinned';
  if (s.includes('TREND_PULLBACK') || s.includes('SCALP')) return 'scalping_auto';
  if (s.includes('PRE_EXPLOSION') || s.includes('PREEXPLOSION') || s.includes('PREBREAKOUT')) {
    return 'pre_explosion';
  }
  if (s.includes('PUMP')) return 'pump';
  if (s.includes('WHALE') || s.includes('CVD')) return 'whale_wall';
  if (s.includes('TELEGRAM')) return 'telegram_signal';
  if (s.includes('MANUAL')) return 'manual';
  return fallback;
}

function resolveStrategyKey(rawText: string | undefined): string {
  const s = (rawText || '').toLowerCase();
  if (s.includes('trend_pullback') || s.includes('trendpullback')) return 'trendPullbackScalper';
  if (s.includes('whale') || s.includes('cvd')) return 'whaleWall';
  if (s.includes('pump')) return 'pumpCandidate';
  if (s.includes('pinned')) return 'pinnedScalp';
  if (s.includes('manual') && !s.includes('scalp')) return 'manualTrade';
  if (s.includes('preexplosion') || s.includes('pre_explosion') || s.includes('pre-explosion')) {
    return 'preExplosion';
  }
  return inferStrategyKeyFromStage(rawText);
}

export function classifyTrainingLossCategory(params: {
  netPnlPct: number;
  exitReason: TrainingExitReason;
  durationMs: number;
  maxProfitPct: number;
  score: number | null;
  rsi: number | null;
  btcRegime: 'risk_on' | 'caution' | 'risk_off' | 'unknown';
  quoteVolume24hUsd: number | null;
  spreadPct: number | null;
}): TrainingLossCategory | null {
  if (params.netPnlPct > 0 || params.exitReason === 'active') {
    return null;
  }
  if (params.exitReason === 'stagnant') {
    return 'stagnant';
  }
  if (params.btcRegime === 'risk_off') {
    return 'btc_reversal';
  }
  if (
    (params.spreadPct !== null && params.spreadPct > 0.08) ||
    (params.quoteVolume24hUsd !== null && params.quoteVolume24hUsd > 0 && params.quoteVolume24hUsd < 1_500_000)
  ) {
    return 'weak_liquidity';
  }
  if (params.maxProfitPct >= 0.45 && params.netPnlPct < 0) {
    return 'false_breakout';
  }
  if ((params.rsi !== null && params.rsi >= 70) || (params.score !== null && params.score < 64)) {
    return 'late_entry';
  }
  if (params.exitReason === 'stop' && params.durationMs > 0 && params.durationMs <= 20 * 60_000) {
    return 'tight_stop';
  }
  return params.exitReason === 'stop' ? 'tight_stop' : 'unclassified';
}

function mapPaperExitReason(status: PaperTradePosition['status']): TrainingExitReason {
  if (isPaperPositionOpen(status)) return 'active';
  if (status === 'closed_tp3') return 'target';
  if (status === 'closed_sl') return 'stop';
  if (status === 'closed_breakeven') return 'stagnant';
  if (status === 'closed_manual') return 'manual';
  return 'manual';
}

function extractHourAndDayUtc(ts: number): { hourUtc: number; dayOfWeekUtc: number } {
  const safeTs = Number.isFinite(ts) && ts > 0 ? ts : Date.now();
  const d = new Date(safeTs);
  return {
    hourUtc: d.getUTCHours(),
    dayOfWeekUtc: d.getUTCHours() >= 0 ? d.getUTCDay() : 0,
  };
}

function safeFinite(v: unknown): number | null {
  return typeof v === 'number' && Number.isFinite(v) ? v : null;
}

function mapPaperPositionToTrainingRecord(
  pos: PaperTradePosition,
  ctx: {
    scanMap: Map<string, UnifiedScanResult>;
    btcRegime: BtcRegimeSnapshot | null;
    isBinanceTestnet: boolean;
    nowMs: number;
    existingIngestedAt?: number;
  }
): TrainingRecord {
  const isLive = pos.executionMode === 'live_binance';
  const environment: TrainingEnvironment = isLive
    ? ctx.isBinanceTestnet
      ? 'live_testnet'
      : 'live_real'
    : 'paper';

  const fallbackSource: TrainingSource = isLive
    ? ctx.isBinanceTestnet
      ? 'live_testnet'
      : 'live_real'
    : 'paper';

  const source = classifySourceFromText(pos.stageAtEntry, fallbackSource);
  const strategy = resolveStrategyKey(pos.stageAtEntry);
  const labels = resolveStrategyLabels(strategy);
  const exitReason = mapPaperExitReason(pos.status);
  const exitTime = isPaperPositionOpen(pos.status) ? null : pos.closedAt ?? pos.updatedAt;
  const durationMs = Math.max(0, (exitTime ?? ctx.nowMs) - pos.openedAt);

  const scanMatch = ctx.scanMap.get(pos.symbol);
  const btcState: 'risk_on' | 'caution' | 'risk_off' | 'unknown' =
    ctx.btcRegime?.regime ?? 'unknown';

  const peakPrice = pos.peakProfitPrice ?? Math.max(pos.entryPrice, pos.currentPrice);
  const maxProfitPct =
    pos.entryPrice > 0 && peakPrice > pos.entryPrice
      ? Number((((peakPrice - pos.entryPrice) / pos.entryPrice) * 100).toFixed(2))
      : Math.max(0, Number(pos.netPnlPct || 0));

  const maxDrawdownPct =
    pos.netPnlPct < 0 ? Number(Math.abs(pos.netPnlPct).toFixed(2)) : 0;

  const { hourUtc, dayOfWeekUtc } = extractHourAndDayUtc(pos.openedAt);
  const score = safeFinite(pos.scoreAtEntry);
  const rsi = safeFinite(scanMatch?.primaryIndicators?.rsi);
  const quoteVolume24hUsd = safeFinite(scanMatch?.quoteVolume);
  const spreadPct = safeFinite(scanMatch?.ignition?.spreadPct);

  const lossCategory = classifyTrainingLossCategory({
    netPnlPct: pos.netPnlPct,
    exitReason,
    durationMs,
    maxProfitPct,
    score,
    rsi,
    btcRegime: btcState,
    quoteVolume24hUsd,
    spreadPct,
  });

  return {
    id: `paper:${pos.id}`,
    source,
    environment,
    symbol: pos.symbol,
    strategy,
    strategyLabelAr: labels.labelAr,
    strategyLabelEn: labels.labelEn,
    timeframe: pos.timeframe || '5m',
    entryTime: pos.openedAt,
    exitTime,
    entryPrice: pos.entryPrice,
    exitPrice: exitTime ? pos.currentPrice : null,
    netPnlPct: Number(pos.netPnlPct.toFixed(2)),
    netPnlUsd: Number(pos.netPnlUsd.toFixed(4)),
    exitReason,
    durationMs,
    maxProfitPct,
    maxDrawdownPct,
    lossCategory,
    context: {
      score,
      reliabilityScore: safeFinite(scanMatch?.reliabilityScore),
      mtfAligned:
        typeof scanMatch?.mtf?.aligned === 'boolean' ? scanMatch.mtf.aligned : null,
      btcRegime: btcState,
      quoteVolume24hUsd,
      spreadPct,
      volumeRatio: safeFinite(scanMatch?.primaryIndicators?.volumeRatio20),
      rsi,
      atrPct: safeFinite(scanMatch?.primaryIndicators?.atrPct),
      takerBuyPct: safeFinite(scanMatch?.ignition?.takerBuyPct),
      orderbookImbalancePct: safeFinite(scanMatch?.ignition?.orderbookBuyPct),
      hourUtc,
      dayOfWeekUtc,
    },
    ingestedAt: ctx.existingIngestedAt ?? ctx.nowMs,
    originTable: 'paper_positions',
  };
}

function mapTrackedSignalToTrainingRecord(
  sig: TrackedSignalRecord,
  ctx: {
    scanMap: Map<string, UnifiedScanResult>;
    btcRegime: BtcRegimeSnapshot | null;
    nowMs: number;
    existingIngestedAt?: number;
  }
): TrainingRecord {
  const source: TrainingSource =
    sig.source === 'telegram'
      ? 'telegram_signal'
      : classifySourceFromText(`${sig.strategy} ${sig.alertType}`, 'scalping_auto');
  const strategy = sig.strategy || 'earlyDetection';
  const labels = resolveStrategyLabels(strategy);

  let exitReason: TrainingExitReason = 'active';
  let netPnlPct = sig.currentPnlPct;
  let exitPrice: number | null = null;

  if (sig.status === 'tp3_hit' || sig.status === 'tp2_hit' || sig.status === 'tp1_hit') {
    exitReason = 'target';
    const refTp =
      sig.status === 'tp3_hit' ? sig.tp3 : sig.status === 'tp2_hit' ? sig.tp2 : sig.tp1;
    exitPrice = refTp > 0 ? refTp : sig.currentPrice;
    if (sig.entryPrice > 0 && exitPrice > 0) {
      // Deduct conservative 0.2% round-trip Spot fee for realistic net training comparison
      netPnlPct = Number((((exitPrice - sig.entryPrice) / sig.entryPrice) * 100 - 0.2).toFixed(2));
    }
  } else if (sig.status === 'sl_hit') {
    exitReason = 'stop';
    exitPrice = sig.stopLoss > 0 ? sig.stopLoss : sig.currentPrice;
    if (sig.entryPrice > 0 && exitPrice > 0) {
      netPnlPct = Number((((exitPrice - sig.entryPrice) / sig.entryPrice) * 100 - 0.2).toFixed(2));
    }
  } else if (sig.closedAt) {
    exitReason = 'manual';
    exitPrice = sig.currentPrice;
  }

  const exitTime = sig.closedAt ?? (exitReason !== 'active' ? sig.updatedAt : null);
  const durationMs = Math.max(0, (exitTime ?? sig.updatedAt ?? ctx.nowMs) - sig.createdAt);
  const maxDrawdownPct =
    sig.entryPrice > 0 && sig.lowestPrice > 0 && sig.lowestPrice < sig.entryPrice
      ? Number((((sig.entryPrice - sig.lowestPrice) / sig.entryPrice) * 100).toFixed(2))
      : netPnlPct < 0
        ? Number(Math.abs(netPnlPct).toFixed(2))
        : 0;

  const scanMatch = ctx.scanMap.get(sig.symbol);
  const btcState = ctx.btcRegime?.regime ?? 'unknown';
  const { hourUtc, dayOfWeekUtc } = extractHourAndDayUtc(sig.createdAt);
  const rsi = safeFinite(scanMatch?.primaryIndicators?.rsi);
  const quoteVolume24hUsd = safeFinite(scanMatch?.quoteVolume);
  const spreadPct = safeFinite(scanMatch?.ignition?.spreadPct);

  const lossCategory = classifyTrainingLossCategory({
    netPnlPct,
    exitReason,
    durationMs,
    maxProfitPct: Math.max(0, sig.maxGainPct),
    score: safeFinite(sig.score),
    rsi,
    btcRegime: btcState,
    quoteVolume24hUsd,
    spreadPct,
  });

  return {
    id: `tracked:${sig.id}`,
    source,
    environment: 'signal_tracking',
    symbol: sig.symbol,
    strategy,
    strategyLabelAr: labels.labelAr,
    strategyLabelEn: labels.labelEn,
    timeframe: sig.timeframe || '15m',
    entryTime: sig.createdAt,
    exitTime,
    entryPrice: sig.entryPrice,
    exitPrice,
    netPnlPct: Number(netPnlPct.toFixed(2)),
    netPnlUsd: null,
    exitReason,
    durationMs,
    maxProfitPct: Math.max(0, Number((sig.maxGainPct || 0).toFixed(2))),
    maxDrawdownPct,
    lossCategory,
    context: {
      score: safeFinite(sig.score),
      reliabilityScore: safeFinite(sig.reliabilityScore),
      mtfAligned:
        typeof scanMatch?.mtf?.aligned === 'boolean' ? scanMatch.mtf.aligned : null,
      btcRegime: btcState,
      quoteVolume24hUsd,
      spreadPct,
      volumeRatio: safeFinite(scanMatch?.primaryIndicators?.volumeRatio20),
      rsi,
      atrPct: safeFinite(scanMatch?.primaryIndicators?.atrPct),
      takerBuyPct: safeFinite(scanMatch?.ignition?.takerBuyPct),
      orderbookImbalancePct: safeFinite(scanMatch?.ignition?.orderbookBuyPct),
      hourUtc,
      dayOfWeekUtc,
    },
    ingestedAt: ctx.existingIngestedAt ?? ctx.nowMs,
    originTable: 'tracked_signals',
  };
}

function mapPlatformOutcomeToTrainingRecord(
  outcome: SignalOutcomeRecord,
  signal: PlatformSignal | undefined,
  ctx: {
    nowMs: number;
    existingIngestedAt?: number;
  }
): TrainingRecord | null {
  if (outcome.isDemo || signal?.isDemo) return null;

  const entryTime = signal?.detectedAt ?? outcome.createdAt;
  const entryPrice = outcome.referencePrice ?? signal?.entryPrice ?? 0;
  if (entryPrice <= 0) return null;

  const source: TrainingSource =
    signal?.source === 'telegram'
      ? 'telegram_signal'
      : signal?.source === 'manual'
        ? 'manual'
        : classifySourceFromText(outcome.strategyId, 'pre_explosion');

  const strategy = resolveStrategyKey(outcome.strategyId);
  const labels = resolveStrategyLabels(strategy);

  let exitReason: TrainingExitReason = 'active';
  if (outcome.milestoneHit === 'tp1' || outcome.milestoneHit === 'tp2' || outcome.milestoneHit === 'tp3') {
    exitReason = 'target';
  } else if (outcome.milestoneHit === 'sl') {
    exitReason = 'stop';
  } else if (outcome.milestoneHit === 'expired') {
    exitReason = 'stagnant';
  }

  const exitTime =
    outcome.evaluationStatus === 'completed'
      ? outcome.evaluatedAt ?? outcome.updatedAt
      : null;

  const netPnlPct = Number((outcome.finalReturnPct ?? 0).toFixed(2));
  const durationMs =
    outcome.durationSeconds !== null
      ? Math.max(0, outcome.durationSeconds * 1000)
      : Math.max(0, (exitTime ?? ctx.nowMs) - entryTime);
  const maxProfitPct = Math.max(0, Number((outcome.maxFavorableMovePct ?? 0).toFixed(2)));
  const maxDrawdownPct = Math.max(0, Number(Math.abs(outcome.maxAdverseMovePct ?? 0).toFixed(2)));

  const btcRegime: 'risk_on' | 'caution' | 'risk_off' | 'unknown' =
    outcome.marketRegime === 'downtrend'
      ? 'risk_off'
      : outcome.marketRegime === 'uptrend'
        ? 'risk_on'
        : outcome.marketRegime === 'sideways'
          ? 'caution'
          : 'unknown';

  const { hourUtc, dayOfWeekUtc } = extractHourAndDayUtc(entryTime);
  const score = safeFinite(signal?.score);
  const rsi = safeFinite(signal?.snapshot?.rsi);
  const quoteVolume24hUsd = safeFinite(signal?.snapshot?.quoteVolume);
  const spreadPct = safeFinite(signal?.snapshot?.spreadPct);

  const lossCategory = classifyTrainingLossCategory({
    netPnlPct,
    exitReason,
    durationMs,
    maxProfitPct,
    score,
    rsi,
    btcRegime,
    quoteVolume24hUsd,
    spreadPct,
  });

  const targetPrice =
    outcome.milestoneHit === 'tp3'
      ? outcome.tp3Price
      : outcome.milestoneHit === 'tp2'
        ? outcome.tp2Price
        : outcome.milestoneHit === 'tp1'
          ? outcome.tp1Price
          : outcome.milestoneHit === 'sl'
            ? outcome.stopLossPrice
            : null;

  return {
    id: `platform:${outcome.id}`,
    source,
    environment: 'signal_tracking',
    symbol: outcome.symbol,
    strategy,
    strategyLabelAr: labels.labelAr,
    strategyLabelEn: labels.labelEn,
    timeframe: outcome.timeframe || '15m',
    entryTime,
    exitTime,
    entryPrice,
    exitPrice: targetPrice ?? (exitTime ? entryPrice * (1 + netPnlPct / 100) : null),
    netPnlPct,
    netPnlUsd: null,
    exitReason,
    durationMs,
    maxProfitPct,
    maxDrawdownPct,
    lossCategory,
    context: {
      score,
      reliabilityScore: safeFinite(signal?.snapshot?.reliabilityScore),
      mtfAligned: null,
      btcRegime,
      quoteVolume24hUsd,
      spreadPct,
      volumeRatio: safeFinite(signal?.snapshot?.volumeRatio20),
      rsi,
      atrPct: null,
      takerBuyPct: safeFinite(signal?.snapshot?.takerBuyPct),
      orderbookImbalancePct: null,
      hourUtc,
      dayOfWeekUtc,
    },
    ingestedAt: ctx.existingIngestedAt ?? ctx.nowMs,
    originTable: 'platform_signals',
  };
}

export class TrainingCollectorStore {
  private filePath: string;
  private data: TrainingStorePersistedData;

  constructor(filePath = DEFAULT_TRAINING_DB_FILE) {
    this.filePath = filePath;
    this.data = this.load();
  }

  private load(): TrainingStorePersistedData {
    const empty: TrainingStorePersistedData = {
      schemaVersion: 1,
      records: [],
      appliedRecommendations: [],
      lastSyncAt: null,
    };
    try {
      if (!fs.existsSync(this.filePath)) return empty;
      const raw = fs.readFileSync(this.filePath, 'utf-8');
      const parsed = JSON.parse(raw) as Partial<TrainingStorePersistedData>;
      return {
        schemaVersion: 1,
        records: Array.isArray(parsed.records) ? parsed.records : [],
        appliedRecommendations: Array.isArray(parsed.appliedRecommendations)
          ? parsed.appliedRecommendations
          : [],
        lastSyncAt: typeof parsed.lastSyncAt === 'number' ? parsed.lastSyncAt : null,
      };
    } catch {
      return empty;
    }
  }

  private persist(): void {
    try {
      const dir = path.dirname(this.filePath);
      if (!fs.existsSync(dir)) {
        fs.mkdirSync(dir, { recursive: true });
      }
      const tmp = `${this.filePath}.tmp`;
      fs.writeFileSync(tmp, JSON.stringify(this.data, null, 2), 'utf-8');
      fs.renameSync(tmp, this.filePath);
    } catch {
      // Ignore write failures in read-only test contexts
    }
  }

  /**
   * Idempotently collects records from all read-only sources without duplicating
   * already-stored trades and without modifying any trading state or config.
   */
  syncIncremental(inputs: TrainingCollectionInputs): {
    addedCount: number;
    updatedCount: number;
    totalRecords: number;
  } {
    const nowMs = inputs.nowMs ?? Date.now();
    const scanMap = new Map<string, UnifiedScanResult>();
    for (const r of inputs.scanResultsSnapshot ?? []) {
      scanMap.set(r.symbol, r);
    }

    const byId = new Map<string, TrainingRecord>();
    for (const rec of this.data.records) {
      byId.set(rec.id, rec);
    }

    let addedCount = 0;
    let updatedCount = 0;

    const upsert = (candidate: TrainingRecord | null) => {
      if (!candidate) return;
      const prev = byId.get(candidate.id);
      if (!prev) {
        byId.set(candidate.id, candidate);
        addedCount++;
        return;
      }
      // Idempotency: closed trades remain immutable unless new exit metadata improved
      const prevClosed = prev.exitTime !== null && prev.exitReason !== 'active';
      const nextClosed = candidate.exitTime !== null && candidate.exitReason !== 'active';
      if (prevClosed && nextClosed) {
        return;
      }
      if (
        prev.exitReason !== candidate.exitReason ||
        prev.netPnlPct !== candidate.netPnlPct ||
        prev.exitTime !== candidate.exitTime ||
        prev.maxProfitPct !== candidate.maxProfitPct
      ) {
        byId.set(candidate.id, {
          ...candidate,
          ingestedAt: prev.ingestedAt,
        });
        updatedCount++;
      }
    };

    for (const pos of inputs.paperPositions ?? []) {
      const existing = byId.get(`paper:${pos.id}`);
      upsert(
        mapPaperPositionToTrainingRecord(pos, {
          scanMap,
          btcRegime: inputs.btcRegime ?? null,
          isBinanceTestnet: Boolean(inputs.isBinanceTestnet),
          nowMs,
          existingIngestedAt: existing?.ingestedAt,
        })
      );
    }

    for (const sig of inputs.trackedSignals ?? []) {
      const existing = byId.get(`tracked:${sig.id}`);
      upsert(
        mapTrackedSignalToTrainingRecord(sig, {
          scanMap,
          btcRegime: inputs.btcRegime ?? null,
          nowMs,
          existingIngestedAt: existing?.ingestedAt,
        })
      );
    }

    const signalMap = new Map<string, PlatformSignal>();
    for (const ps of inputs.platformSignals ?? []) {
      if (!ps.isDemo) signalMap.set(ps.id, ps);
    }
    for (const out of inputs.platformOutcomes ?? []) {
      if (out.isDemo) continue;
      const existing = byId.get(`platform:${out.id}`);
      upsert(
        mapPlatformOutcomeToTrainingRecord(out, signalMap.get(out.signalId), {
          nowMs,
          existingIngestedAt: existing?.ingestedAt,
        })
      );
    }

    // Deduplicate also across identical platform & tracked telegram entries by symbol+entryTime proximity?
    // Stable origin IDs already prevent duplication within each source while preserving environment distinction.
    const nextRecords = Array.from(byId.values())
      .sort((a, b) => b.entryTime - a.entryTime)
      .slice(0, 5000);

    if (addedCount > 0 || updatedCount > 0 || this.data.lastSyncAt === null) {
      this.data.records = nextRecords;
      this.data.lastSyncAt = nowMs;
      this.persist();
    }

    return {
      addedCount,
      updatedCount,
      totalRecords: nextRecords.length,
    };
  }

  getRecords(): TrainingRecord[] {
    return structuredClone(this.data.records);
  }

  getLastSyncAt(): number | null {
    return this.data.lastSyncAt;
  }

  getAppliedRecommendations(): TrainingAppliedLogEntry[] {
    return structuredClone(this.data.appliedRecommendations);
  }

  logManualRecommendationApplied(
    entry: Omit<TrainingAppliedLogEntry, 'id' | 'appliedAt'> & { appliedAt?: number }
  ): TrainingAppliedLogEntry {
    const record: TrainingAppliedLogEntry = {
      ...entry,
      id: `tr-app-${Date.now()}-${Math.floor(Math.random() * 10000)}`,
      appliedAt: entry.appliedAt ?? Date.now(),
    };
    this.data.appliedRecommendations.unshift(record);
    if (this.data.appliedRecommendations.length > 200) {
      this.data.appliedRecommendations.length = 200;
    }
    this.persist();
    return structuredClone(record);
  }
}

export const trainingCollectorStore = new TrainingCollectorStore();
