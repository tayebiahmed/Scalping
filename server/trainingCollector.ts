import crypto from 'crypto';
import fs from 'fs';
import os from 'os';
import path from 'path';
import {
  DEFAULT_PAPER_CONFIG,
} from '../src/engine/paperTrading.ts';
import {
  inferStrategyKeyFromStage,
  STRATEGY_META_MAP,
} from '../src/engine/quantIntelligence.ts';
import type {
  AppliedRecommendationLog,
  TrainingBtcRegimeTag,
  TrainingEnvironment,
  TrainingExitReason,
  TrainingRecord,
  TrainingSource,
} from '../src/engine/trainingTypes.ts';
import type {
  BtcRegimeSnapshot,
  PaperPortfolioState,
  PaperTradePosition,
  Timeframe,
  TrackedSignalRecord,
  UnifiedScanResult,
} from '../src/engine/types.ts';
import type {
  AuditLogEntry,
  PlatformSignal,
  SignalOutcomeRecord,
} from '../src/engine/platformTypes.ts';
import { platformDatabase } from './platformDatabase.ts';

const DEFAULT_TRAINING_STORE_FILE = process.env.VERCEL
  ? path.join(os.tmpdir(), 'cryptoscanner-data', 'training-store.json')
  : path.resolve(process.cwd(), 'data', 'training-store.json');

const TRAINING_DB_TABLE = 'cryptoscanner_training_state';
const MAX_STORED_TRAINING_RECORDS = 5000;
const MAX_APPLIED_LOGS = 200;
const DEFAULT_FEES_PCT_ROUND_TRIP = Number(
  ((DEFAULT_PAPER_CONFIG.feePct ?? 0.1) * 2).toFixed(3)
);

function toFiniteNumberOrNull(v: unknown): number | null {
  return typeof v === 'number' && Number.isFinite(v) ? v : null;
}

const SECRET_FIELD_REGEX = /api_?key|api_?secret|password|token|secret|hash|cookie|authorization|session_?id|database_url/i;

export interface TrainingPersistedStore {
  schemaVersion: number;
  lastCollectedAt: number | null;
  records: TrainingRecord[];
  appliedRecommendations: AppliedRecommendationLog[];
}

export interface TrainingCollectionInput {
  paperPortfolio: PaperPortfolioState;
  trackedSignals: TrackedSignalRecord[];
  platformSignals?: PlatformSignal[];
  platformOutcomes?: SignalOutcomeRecord[];
  auditLogs?: AuditLogEntry[];
  scanResults?: UnifiedScanResult[];
  btcRegime?: BtcRegimeSnapshot | null;
  binanceTestnetActive?: boolean;
  nowMs?: number;
}

export interface TrainingCollectionSummary {
  added: number;
  updated: number;
  total: number;
  collectedAt: number;
}

function getStrategyLabels(strategyKey: string): { labelAr: string; labelEn: string } {
  return (
    STRATEGY_META_MAP[strategyKey] || {
      labelAr: strategyKey || 'استراتيجية مخصصة',
      labelEn: strategyKey || 'Custom Strategy',
    }
  );
}

function normalizeBtcRegime(raw: string | undefined | null): TrainingBtcRegimeTag {
  const s = (raw || '').toLowerCase();
  if (s === 'bullish' || s === 'uptrend' || s === 'risk_on') return 'bullish';
  if (s === 'neutral' || s === 'sideways') return 'neutral';
  if (s === 'caution') return 'caution';
  if (s === 'bearish' || s === 'downtrend' || s === 'risk_off') return 'bearish';
  return 'unknown';
}

function isPositionClosed(status: PaperTradePosition['status']): boolean {
  return (
    status !== 'open' &&
    status !== 'tp1_partial' &&
    status !== 'tp2_partial'
  );
}

function mapPositionExitReason(pos: PaperTradePosition): TrainingExitReason {
  if (pos.status === 'closed_tp3' || pos.tp1Hit || pos.tp2Hit || pos.tp3Hit) {
    return 'target';
  }
  if (pos.status === 'closed_sl') {
    return 'stop_loss';
  }
  const durationMs = Math.max(0, (pos.closedAt ?? pos.updatedAt) - pos.openedAt);
  if (pos.status === 'closed_manual') {
    if (pos.netPnlUsd < 0 && durationMs >= 4 * 3_600_000 && Math.abs(pos.netPnlPct) < 0.8) {
      return 'stagnant';
    }
    if (pos.netPnlUsd > 0 && pos.netPnlPct >= 0.6 && pos.tp1Hit) {
      return 'target';
    }
    return 'manual';
  }
  return 'reversal';
}

function mapSignalExitReason(sig: TrackedSignalRecord): TrainingExitReason {
  if (
    sig.status === 'tp3_hit' ||
    sig.status === 'tp2_hit' ||
    sig.status === 'tp1_hit' ||
    sig.tp1HitAt
  ) {
    return 'target';
  }
  if (sig.status === 'sl_hit' || sig.slHitAt) {
    return 'stop_loss';
  }
  return 'stagnant';
}

function resolvePaperSubSource(stageAtEntry: string | undefined): TrainingSource {
  const s = (stageAtEntry || '').toUpperCase();
  if (s.includes('PINNED_SCALP')) return 'scalping_pinned';
  if (s.includes('AUTO') || s.includes('INTEL_ROTATION')) return 'scalping_auto';
  if (s.includes('PRE_EXPLOSION') || s.includes('PREEXPLOSION')) return 'pre_explosion';
  if (s.includes('PUMP') || s.includes('PRE-PUMP') || s.includes('PREPUMP')) return 'pump';
  if (s.includes('WHALE') || s.includes('CVD')) return 'whale_wall';
  if (s.includes('MANUAL')) return 'manual';
  return 'paper';
}

function resolveSignalSource(sig: TrackedSignalRecord): TrainingSource {
  const alertTxt = `${sig.alertType || ''} ${sig.alertTypeAr || ''}`.toLowerCase();
  if (sig.source === 'telegram' || Boolean(sig.telegramMessageId)) {
    return 'telegram_signal';
  }
  if (alertTxt.includes('whale') || alertTxt.includes('حيتان')) return 'whale_wall';
  if (alertTxt.includes('pump') || alertTxt.includes('بامب')) return 'pump';
  if ((sig.strategy as string) === 'preExplosion' || sig.strategy === 'preBreakout') {
    return 'pre_explosion';
  }
  if (sig.strategy === 'scalpingExplosion' || sig.strategy === 'scalping') {
    return 'scalping_auto';
  }
  return 'manual';
}

function resolvePlatformSignalSource(sig: PlatformSignal): TrainingSource {
  if (sig.source === 'telegram') return 'telegram_signal';
  if (sig.strategyId === 'preBreakout' || sig.strategyId === 'preExplosion') {
    return 'pre_explosion';
  }
  if (sig.strategyId === 'explosion') return 'pump';
  if (sig.strategyId === 'scalpingExplosion' || sig.strategyId === 'scalping') {
    return 'scalping_auto';
  }
  if (sig.source === 'manual') return 'manual';
  return 'pump';
}

export function sanitizeTrainingValue<T>(value: T): T {
  if (Array.isArray(value)) {
    return value.map((item) => sanitizeTrainingValue(item)) as unknown as T;
  }
  if (value && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (SECRET_FIELD_REGEX.test(k)) continue;
      out[k] = sanitizeTrainingValue(v);
    }
    return out as T;
  }
  return value;
}

export class TrainingCollectorStore {
  private readonly filePath: string;
  private readonly useDatabase: boolean;
  private state: TrainingPersistedStore;
  private dbInitialized = false;
  private pendingPersistTimer: NodeJS.Timeout | null = null;

  constructor(options?: { filePath?: string; useDatabase?: boolean }) {
    this.filePath = options?.filePath || DEFAULT_TRAINING_STORE_FILE;
    this.useDatabase =
      options?.useDatabase ?? Boolean(!options?.filePath && platformDatabase);
    this.state = this.loadFromDisk();
  }

  private createDefaults(): TrainingPersistedStore {
    return {
      schemaVersion: 1,
      lastCollectedAt: null,
      records: [],
      appliedRecommendations: [],
    };
  }

  private loadFromDisk(): TrainingPersistedStore {
    try {
      if (!fs.existsSync(this.filePath)) {
        return this.createDefaults();
      }
      const raw = fs.readFileSync(this.filePath, 'utf-8');
      if (!raw.trim()) return this.createDefaults();
      const parsed = JSON.parse(raw) as Partial<TrainingPersistedStore>;
      return {
        schemaVersion: Number(parsed.schemaVersion) || 1,
        lastCollectedAt:
          typeof parsed.lastCollectedAt === 'number' ? parsed.lastCollectedAt : null,
        records: Array.isArray(parsed.records) ? parsed.records : [],
        appliedRecommendations: Array.isArray(parsed.appliedRecommendations)
          ? parsed.appliedRecommendations
          : [],
      };
    } catch {
      return this.createDefaults();
    }
  }

  async initDatabase(): Promise<void> {
    if (!this.useDatabase || !platformDatabase || this.dbInitialized) return;
    try {
      await platformDatabase.query(`
        CREATE TABLE IF NOT EXISTS ${TRAINING_DB_TABLE} (
          id TEXT PRIMARY KEY,
          state_json JSONB NOT NULL,
          updated_at BIGINT NOT NULL
        );
      `);
      const res = await platformDatabase.query<{ state_json: TrainingPersistedStore }>(
        `SELECT state_json FROM ${TRAINING_DB_TABLE} WHERE id = 'primary' LIMIT 1`
      );
      if (res.rows[0]?.state_json) {
        const dbState = res.rows[0].state_json;
        const existingMap = new Map<string, TrainingRecord>();
        for (const r of dbState.records || []) {
          existingMap.set(r.dedupKey, r);
        }
        for (const r of this.state.records) {
          if (!existingMap.has(r.dedupKey)) {
            existingMap.set(r.dedupKey, r);
          }
        }
        this.state = {
          schemaVersion: dbState.schemaVersion || 1,
          lastCollectedAt: Math.max(
            dbState.lastCollectedAt || 0,
            this.state.lastCollectedAt || 0
          ) || null,
          records: Array.from(existingMap.values())
            .sort((a, b) => b.exitTime - a.exitTime)
            .slice(0, MAX_STORED_TRAINING_RECORDS),
          appliedRecommendations:
            (dbState.appliedRecommendations?.length ?? 0) >=
            this.state.appliedRecommendations.length
              ? dbState.appliedRecommendations
              : this.state.appliedRecommendations,
        };
        this.writeDisk();
      } else if (this.state.records.length > 0) {
        await this.flushDatabase();
      }
      this.dbInitialized = true;
    } catch (err) {
      console.error(
        '[training-collector] Failed PostgreSQL init (continuing with isolated file store):',
        err instanceof Error ? err.message : err
      );
    }
  }

  private writeDisk(): void {
    try {
      const dir = path.dirname(this.filePath);
      if (!fs.existsSync(dir)) {
        fs.mkdirSync(dir, { recursive: true });
      }
      const tmp = `${this.filePath}.tmp`;
      fs.writeFileSync(tmp, JSON.stringify(this.state, null, 2), 'utf-8');
      fs.renameSync(tmp, this.filePath);
    } catch (err) {
      console.error(
        '[training-collector] Failed disk persistence:',
        err instanceof Error ? err.message : err
      );
    }
  }

  private async flushDatabase(): Promise<void> {
    if (!this.useDatabase || !platformDatabase) return;
    try {
      await platformDatabase.query(
        `
        INSERT INTO ${TRAINING_DB_TABLE} (id, state_json, updated_at)
        VALUES ('primary', $1::jsonb, $2)
        ON CONFLICT (id) DO UPDATE SET
          state_json = EXCLUDED.state_json,
          updated_at = EXCLUDED.updated_at
        `,
        [JSON.stringify(this.state), Date.now()]
      );
    } catch (err) {
      console.error(
        '[training-collector] Failed PostgreSQL sync:',
        err instanceof Error ? err.message : err
      );
    }
  }

  private persist(): void {
    this.writeDisk();
    if (this.useDatabase && platformDatabase) {
      if (this.pendingPersistTimer) clearTimeout(this.pendingPersistTimer);
      this.pendingPersistTimer = setTimeout(() => {
        void this.flushDatabase();
      }, 250);
    }
  }

  /**
   * Incremental & strictly idempotent collection from all system sources.
   * Never modifies any source collection, portfolio, or trading setting.
   */
  collectFromSources(input: TrainingCollectionInput): TrainingCollectionSummary {
    const now = input.nowMs ?? Date.now();
    const scanBySymbol = new Map<string, UnifiedScanResult>();
    for (const r of input.scanResults || []) {
      scanBySymbol.set(r.symbol.toUpperCase(), r);
    }

    const platformSignalBySymbol = new Map<string, PlatformSignal>();
    for (const s of input.platformSignals || []) {
      if (s.isDemo) continue;
      if (!platformSignalBySymbol.has(s.symbol)) {
        platformSignalBySymbol.set(s.symbol, s);
      }
    }

    const auditByTargetId = new Map<string, AuditLogEntry>();
    const manualCloseTargetIds = new Set<string>();
    for (const log of input.auditLogs || []) {
      if (log.targetId && !auditByTargetId.has(log.targetId)) {
        auditByTargetId.set(log.targetId, log);
      }
      if (
        log.targetId &&
        (log.action === 'paper_trade.close' ||
          log.action === 'live_binance.manual_sell')
      ) {
        manualCloseTargetIds.add(log.targetId);
      }
    }

    const defaultBtcRegime = normalizeBtcRegime(input.btcRegime?.regime);
    const defaultBtc1h =
      typeof input.btcRegime?.change1hPct === 'number' &&
      Number.isFinite(input.btcRegime.change1hPct)
        ? Number(input.btcRegime.change1hPct.toFixed(2))
        : null;

    const existingIndex = new Map<string, number>();
    this.state.records.forEach((rec, idx) => {
      existingIndex.set(rec.dedupKey, idx);
    });

    let added = 0;
    let updated = 0;

    const upsertRecord = (rec: TrainingRecord) => {
      const clean = sanitizeTrainingValue(rec);
      const existingIdx = existingIndex.get(clean.dedupKey);
      if (existingIdx === undefined) {
        this.state.records.push(clean);
        existingIndex.set(clean.dedupKey, this.state.records.length - 1);
        added += 1;
      } else {
        const prev = this.state.records[existingIdx];
        // Update only if closed timestamp/exit price changed meaningfully
        if (
          prev.exitTime !== clean.exitTime ||
          prev.netPnlPct !== clean.netPnlPct ||
          prev.exitReason !== clean.exitReason
        ) {
          this.state.records[existingIdx] = clean;
          updated += 1;
        }
      }
    };

    // 1. Closed Paper & Live Spot Positions (Strict testnet/paper vs live_real separation)
    const positions = input.paperPortfolio?.positions || [];
    const portfolioFeePct = Number.isFinite(input.paperPortfolio?.config?.feePct)
      ? input.paperPortfolio.config.feePct * 2
      : DEFAULT_FEES_PCT_ROUND_TRIP;

    for (const pos of positions) {
      if (!isPositionClosed(pos.status)) continue;

      const isLive = pos.executionMode === 'live_binance';
      const stageLower = (pos.stageAtEntry || '').toLowerCase();
      const isExplicitTestnet =
        stageLower.includes('testnet') ||
        pos.id.toLowerCase().includes('testnet') ||
        (isLive && Boolean(input.binanceTestnetActive));

      const environment: TrainingEnvironment = !isLive
        ? 'paper'
        : isExplicitTestnet
          ? 'live_testnet'
          : 'live_real';

      const source: TrainingSource = !isLive
        ? resolvePaperSubSource(pos.stageAtEntry)
        : isExplicitTestnet
          ? 'live_testnet'
          : 'live_real';

      const strategyKey = inferStrategyKeyFromStage(pos.stageAtEntry);
      const labels = getStrategyLabels(strategyKey);
      const entryTime = pos.openedAt;
      const exitTime = pos.closedAt || pos.updatedAt || now;
      const entryDate = new Date(entryTime);

      const scan = scanBySymbol.get(pos.symbol.toUpperCase());
      const sigMatch = platformSignalBySymbol.get(pos.symbol.toUpperCase());

      const peakPrice =
        pos.peakProfitPrice && pos.peakProfitPrice > 0
          ? pos.peakProfitPrice
          : Math.max(pos.entryPrice, pos.currentPrice);
      const rawMaxProfitPct =
        pos.entryPrice > 0
          ? Number((((peakPrice - pos.entryPrice) / pos.entryPrice) * 100).toFixed(2))
          : 0;
      const maxProfitPct = Math.max(0, rawMaxProfitPct, pos.netPnlPct);

      const estMaxDrawdownPct =
        pos.netPnlPct < 0
          ? Number(pos.netPnlPct.toFixed(2))
          : pos.stopLoss > 0 && pos.entryPrice > 0 && pos.currentPrice < pos.entryPrice
            ? Number(
                (
                  ((pos.currentPrice - pos.entryPrice) / pos.entryPrice) *
                  100
                ).toFixed(2)
              )
            : 0;

      const exitReason = manualCloseTargetIds.has(pos.id)
        ? 'manual'
        : mapPositionExitReason(pos);
      const targetHit =
        pos.tp1Hit ||
        pos.tp2Hit ||
        pos.tp3Hit ||
        pos.status === 'closed_tp3' ||
        exitReason === 'target';

      const dedupKey = `paper_portfolio:${pos.id}`;
      upsertRecord({
        id: `tr-${crypto.createHash('sha1').update(dedupKey).digest('hex').slice(0, 14)}`,
        dedupKey,
        source,
        environment,
        symbol: pos.symbol.toUpperCase(),
        strategyKey,
        strategyLabelAr: labels.labelAr,
        strategyLabelEn: labels.labelEn,
        timeframe: pos.timeframe,
        entryTime,
        exitTime,
        entryPrice: pos.entryPrice,
        exitPrice: pos.currentPrice,
        netPnlPct: Number(pos.netPnlPct.toFixed(2)),
        netPnlUsd: Number(pos.netPnlUsd.toFixed(4)),
        feesPct:
          pos.initialNotionalUsd > 0 && pos.feesPaidUsd >= 0
            ? Number(((pos.feesPaidUsd / pos.initialNotionalUsd) * 100).toFixed(3))
            : Number(portfolioFeePct.toFixed(3)),
        exitReason,
        durationMs: Math.max(0, exitTime - entryTime),
        maxProfitPct,
        maxDrawdownPct: estMaxDrawdownPct,
        targetHit,
        entryContext: {
          score: Number.isFinite(pos.scoreAtEntry) ? pos.scoreAtEntry : null,
          reliabilityScore:
            scan?.reliabilityScore ??
            sigMatch?.snapshot?.reliabilityScore ??
            (Number.isFinite(pos.scoreAtEntry) ? pos.scoreAtEntry : null),
          mtfAligned: scan?.mtf?.aligned ?? null,
          btcRegime:
            sigMatch?.snapshot?.marketRegime
              ? normalizeBtcRegime(sigMatch.snapshot.marketRegime)
              : defaultBtcRegime,
          btcChange1hPct: defaultBtc1h,
          quoteVolume24h: scan?.quoteVolume ?? sigMatch?.snapshot?.quoteVolume ?? null,
          spreadPct:
            scan?.ignition?.spreadPct ?? sigMatch?.snapshot?.spreadPct ?? null,
          hourUtc: entryDate.getUTCHours(),
          dayOfWeek: entryDate.getUTCDay(),
          rsi: scan?.primaryIndicators?.rsi ?? sigMatch?.snapshot?.rsi ?? null,
          volumeRatio20:
            scan?.primaryIndicators?.volumeRatio20 ??
            sigMatch?.snapshot?.volumeRatio20 ??
            null,
          atrPct: scan?.primaryIndicators?.atrPct ?? null,
          takerBuyPct:
            scan?.ignition?.takerBuyPct ?? sigMatch?.snapshot?.takerBuyPct ?? null,
        },
        originTable: 'paper_portfolio',
        originId: pos.id,
        collectedAt: now,
      });
    }

    // 2. Closed / Resolved Tracked Signals (Telegram & Scanner) -> Strictly signal_tracking environment
    for (const sig of input.trackedSignals || []) {
      const isClosed =
        Boolean(sig.closedAt) ||
        sig.status === 'tp1_hit' ||
        sig.status === 'tp2_hit' ||
        sig.status === 'tp3_hit' ||
        sig.status === 'sl_hit';
      if (!isClosed) continue;

      const labels = getStrategyLabels(sig.strategy);
      const entryTime = sig.createdAt;
      const exitTime = sig.closedAt || sig.updatedAt || now;
      const entryDate = new Date(entryTime);

      let exitPrice = sig.currentPrice;
      let netPnlPct = sig.currentPnlPct;
      if (sig.status === 'tp3_hit' && sig.tp3 > 0 && sig.entryPrice > 0) {
        exitPrice = sig.tp3;
        netPnlPct = Number(
          (((sig.tp3 - sig.entryPrice) / sig.entryPrice) * 100 - DEFAULT_FEES_PCT_ROUND_TRIP).toFixed(2)
        );
      } else if (sig.status === 'tp2_hit' && sig.tp2 > 0 && sig.entryPrice > 0) {
        exitPrice = sig.tp2;
        netPnlPct = Number(
          (((sig.tp2 - sig.entryPrice) / sig.entryPrice) * 100 - DEFAULT_FEES_PCT_ROUND_TRIP).toFixed(2)
        );
      } else if (sig.status === 'tp1_hit' && sig.tp1 > 0 && sig.entryPrice > 0) {
        exitPrice = sig.tp1;
        netPnlPct = Number(
          (((sig.tp1 - sig.entryPrice) / sig.entryPrice) * 100 - DEFAULT_FEES_PCT_ROUND_TRIP).toFixed(2)
        );
      } else if (sig.status === 'sl_hit' && sig.stopLoss > 0 && sig.entryPrice > 0) {
        exitPrice = sig.stopLoss;
        netPnlPct = Number(
          (((sig.stopLoss - sig.entryPrice) / sig.entryPrice) * 100 - DEFAULT_FEES_PCT_ROUND_TRIP).toFixed(2)
        );
      }

      const lowestPct =
        sig.entryPrice > 0 && sig.lowestPrice > 0
          ? Number((((sig.lowestPrice - sig.entryPrice) / sig.entryPrice) * 100).toFixed(2))
          : 0;
      const maxDrawdownPct = Math.min(0, lowestPct, netPnlPct);

      const scan = scanBySymbol.get(sig.symbol.toUpperCase());
      const psMatch = platformSignalBySymbol.get(sig.symbol.toUpperCase());
      const exitReason = mapSignalExitReason(sig);
      const targetHit = exitReason === 'target';

      const dedupKey = `tracked_signals:${sig.id}`;
      upsertRecord({
        id: `tr-${crypto.createHash('sha1').update(dedupKey).digest('hex').slice(0, 14)}`,
        dedupKey,
        source: resolveSignalSource(sig),
        environment: 'signal_tracking',
        symbol: sig.symbol.toUpperCase(),
        strategyKey: sig.strategy,
        strategyLabelAr: labels.labelAr,
        strategyLabelEn: labels.labelEn,
        timeframe: sig.timeframe,
        entryTime,
        exitTime,
        entryPrice: sig.entryPrice,
        exitPrice,
        netPnlPct,
        netPnlUsd: null,
        feesPct: DEFAULT_FEES_PCT_ROUND_TRIP,
        exitReason,
        durationMs: Math.max(0, exitTime - entryTime),
        maxProfitPct: Math.max(0, Number((sig.maxGainPct ?? 0).toFixed(2))),
        maxDrawdownPct,
        targetHit,
        entryContext: {
          score: sig.score,
          reliabilityScore: sig.reliabilityScore,
          mtfAligned: scan?.mtf?.aligned ?? null,
          btcRegime:
            psMatch?.snapshot?.marketRegime
              ? normalizeBtcRegime(psMatch.snapshot.marketRegime)
              : defaultBtcRegime,
          btcChange1hPct: defaultBtc1h,
          quoteVolume24h: scan?.quoteVolume ?? psMatch?.snapshot?.quoteVolume ?? null,
          spreadPct:
            scan?.ignition?.spreadPct ?? psMatch?.snapshot?.spreadPct ?? null,
          hourUtc: entryDate.getUTCHours(),
          dayOfWeek: entryDate.getUTCDay(),
          rsi: psMatch?.snapshot?.rsi ?? scan?.primaryIndicators?.rsi ?? null,
          volumeRatio20:
            psMatch?.snapshot?.volumeRatio20 ??
            scan?.primaryIndicators?.volumeRatio20 ??
            null,
          atrPct: scan?.primaryIndicators?.atrPct ?? null,
          takerBuyPct:
            psMatch?.snapshot?.takerBuyPct ?? scan?.ignition?.takerBuyPct ?? null,
        },
        originTable: 'tracked_signals',
        originId: sig.id,
        collectedAt: now,
      });
    }

    // 3. Completed Platform Signal Outcomes (strictly !isDemo) -> signal_tracking environment
    const signalMap = new Map<string, PlatformSignal>();
    for (const ps of input.platformSignals || []) {
      if (!ps.isDemo) {
        signalMap.set(ps.id, ps);
      }
    }

    for (const outcome of input.platformOutcomes || []) {
      if (outcome.isDemo || outcome.evaluationStatus !== 'completed') continue;
      const sig = signalMap.get(outcome.signalId);
      const entryTime = sig?.detectedAt ?? outcome.createdAt;
      const exitTime = outcome.evaluatedAt ?? outcome.updatedAt ?? now;
      const entryDate = new Date(entryTime);
      const labels = getStrategyLabels(outcome.strategyId);

      const exitReason: TrainingExitReason =
        outcome.milestoneHit === 'tp1' ||
        outcome.milestoneHit === 'tp2' ||
        outcome.milestoneHit === 'tp3'
          ? 'target'
          : outcome.milestoneHit === 'sl'
            ? 'stop_loss'
            : 'stagnant';

      const entryPrice = outcome.referencePrice || sig?.entryPrice || 0;
      const finalReturnPct = outcome.finalReturnPct ?? 0;
      const estExitPrice =
        entryPrice > 0
          ? Number((entryPrice * (1 + finalReturnPct / 100)).toFixed(8))
          : 0;

      const scan = scanBySymbol.get(outcome.symbol.toUpperCase());
      const dedupKey = `platform_signals:${outcome.id}`;
      upsertRecord({
        id: `tr-${crypto.createHash('sha1').update(dedupKey).digest('hex').slice(0, 14)}`,
        dedupKey,
        source: sig ? resolvePlatformSignalSource(sig) : 'pump',
        environment: 'signal_tracking',
        symbol: outcome.symbol.toUpperCase(),
        strategyKey: outcome.strategyId,
        strategyLabelAr: labels.labelAr,
        strategyLabelEn: labels.labelEn,
        timeframe: outcome.timeframe,
        entryTime,
        exitTime,
        entryPrice,
        exitPrice: estExitPrice,
        netPnlPct: Number(finalReturnPct.toFixed(2)),
        netPnlUsd: null,
        feesPct: Number(
          ((outcome.feePctIncluded + outcome.slippagePctIncluded) * 2).toFixed(3)
        ),
        exitReason,
        durationMs: Math.max(0, (outcome.durationSeconds ?? 0) * 1000 || exitTime - entryTime),
        maxProfitPct: Math.max(0, Number((outcome.maxFavorableMovePct ?? 0).toFixed(2))),
        maxDrawdownPct: Math.min(0, Number((outcome.maxAdverseMovePct ?? 0).toFixed(2))),
        targetHit: exitReason === 'target' || outcome.success === true,
        entryContext: {
          score: sig?.score ?? toFiniteNumberOrNull(outcome.metrics?.initialScore),
          reliabilityScore:
            sig?.snapshot?.reliabilityScore ??
            toFiniteNumberOrNull(outcome.metrics?.reliabilityScore),
          mtfAligned: scan?.mtf?.aligned ?? null,
          btcRegime: normalizeBtcRegime(outcome.marketRegime),
          btcChange1hPct: defaultBtc1h,
          quoteVolume24h: sig?.snapshot?.quoteVolume ?? scan?.quoteVolume ?? null,
          spreadPct: sig?.snapshot?.spreadPct ?? scan?.ignition?.spreadPct ?? null,
          hourUtc: entryDate.getUTCHours(),
          dayOfWeek: entryDate.getUTCDay(),
          rsi: sig?.snapshot?.rsi ?? scan?.primaryIndicators?.rsi ?? null,
          volumeRatio20:
            sig?.snapshot?.volumeRatio20 ??
            scan?.primaryIndicators?.volumeRatio20 ??
            null,
          atrPct: scan?.primaryIndicators?.atrPct ?? null,
          takerBuyPct:
            sig?.snapshot?.takerBuyPct ?? scan?.ignition?.takerBuyPct ?? null,
        },
        originTable: 'platform_signals',
        originId: outcome.id,
        collectedAt: now,
      });
    }

    // 4. Enrich exit reasons from audit logs where manual liquidation or whale action occurred
    for (const targetId of manualCloseTargetIds) {
      const key = `paper_portfolio:${targetId}`;
      const idx = existingIndex.get(key);
      if (idx !== undefined && this.state.records[idx].exitReason !== 'manual') {
        this.state.records[idx] = {
          ...this.state.records[idx],
          exitReason: 'manual',
        };
        updated += 1;
      }
    }

    if (this.state.records.length > MAX_STORED_TRAINING_RECORDS) {
      this.state.records.sort((a, b) => b.exitTime - a.exitTime);
      this.state.records.length = MAX_STORED_TRAINING_RECORDS;
    } else {
      this.state.records.sort((a, b) => b.exitTime - a.exitTime);
    }

    if (added > 0 || updated > 0 || this.state.lastCollectedAt === null) {
      this.state.lastCollectedAt = now;
      this.persist();
    }

    return {
      added,
      updated,
      total: this.state.records.length,
      collectedAt: this.state.lastCollectedAt ?? now,
    };
  }

  getRecords(filter?: {
    environment?: TrainingEnvironment | 'all_isolated';
    source?: TrainingSource;
    strategyKey?: string;
    symbol?: string;
    outcome?: 'win' | 'loss' | 'all';
    days?: number;
    nowMs?: number;
  }): TrainingRecord[] {
    const now = filter?.nowMs ?? Date.now();
    const cutoff =
      filter?.days && filter.days > 0 ? now - filter.days * 86_400_000 : 0;

    return this.state.records
      .filter((r) => {
        if (
          filter?.environment &&
          filter.environment !== 'all_isolated' &&
          r.environment !== filter.environment
        ) {
          return false;
        }
        if (filter?.source && r.source !== filter.source) return false;
        if (filter?.strategyKey && r.strategyKey !== filter.strategyKey) return false;
        if (filter?.symbol && r.symbol !== filter.symbol.toUpperCase()) return false;
        if (filter?.outcome === 'win' && r.netPnlPct <= 0) return false;
        if (filter?.outcome === 'loss' && r.netPnlPct > 0) return false;
        if (cutoff > 0 && r.exitTime < cutoff) return false;
        return true;
      })
      .map((r) => structuredClone(r));
  }

  getLastCollectedAt(): number | null {
    return this.state.lastCollectedAt;
  }

  listAppliedRecommendations(): AppliedRecommendationLog[] {
    return structuredClone(this.state.appliedRecommendations);
  }

  recordAppliedRecommendation(
    entry: Omit<AppliedRecommendationLog, 'id' | 'appliedAt'> & {
      appliedAt?: number;
    }
  ): AppliedRecommendationLog {
    const clean = sanitizeTrainingValue(entry);
    const saved: AppliedRecommendationLog = {
      ...clean,
      id: `app-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`,
      appliedAt: entry.appliedAt ?? Date.now(),
    };
    this.state.appliedRecommendations.unshift(saved);
    if (this.state.appliedRecommendations.length > MAX_APPLIED_LOGS) {
      this.state.appliedRecommendations.length = MAX_APPLIED_LOGS;
    }
    this.persist();
    return structuredClone(saved);
  }
}

export const trainingCollector = new TrainingCollectorStore();
