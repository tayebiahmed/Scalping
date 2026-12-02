import fs from 'fs';
import path from 'path';
import type {
  AlertLogEntry,
  ScannerSettings,
  SignalHistoryEntry,
  StrategyId,
  TelegramMessageFormatSettings,
  TrackedSignalRecord,
  TrackedSignalSource,
} from '../src/engine/types.ts';

export interface DedupRecord {
  lastStatus: string;
  lastSentAt: number;
  lastScore: number;
}

export interface PersistedState {
  settings: ScannerSettings;
  alertLogs: AlertLogEntry[];
  dedupMap: Record<string, DedupRecord>;
  hourlySentTimestamps: number[];
  watchlist: string[];
  signalHistory: SignalHistoryEntry[];
  trackedSignals: TrackedSignalRecord[];
  telegramStats: {
    lastSuccessAt: number | null;
    lastError: string | null;
  };
  schedulerPaused: boolean;
}

import {
  createDefaultSettings,
  DEFAULT_ENABLED_STRATEGIES,
  DEFAULT_EXCLUDED_ASSETS,
  DEFAULT_TELEGRAM_FORMAT,
} from '../src/engine/defaultSettings.ts';

export {
  createDefaultSettings,
  DEFAULT_ENABLED_STRATEGIES,
  DEFAULT_EXCLUDED_ASSETS,
  DEFAULT_TELEGRAM_FORMAT,
};

const DATA_DIR = path.resolve(process.cwd(), 'data');
const DB_FILE = path.join(DATA_DIR, 'scanner-state.json');

export class StateStorage {
  private state: PersistedState;

  constructor(filePath = DB_FILE) {
    this.filePath = filePath;
    this.state = this.load();
  }

  private filePath: string;

  private load(): PersistedState {
    const defaults: PersistedState = {
      settings: createDefaultSettings(),
      alertLogs: [],
      dedupMap: {},
      hourlySentTimestamps: [],
      watchlist: ['BTCUSDT', 'ETHUSDT', 'SOLUSDT'],
      signalHistory: [],
      trackedSignals: [],
      telegramStats: {
        lastSuccessAt: null,
        lastError: null,
      },
      schedulerPaused: false,
    };

    try {
      if (fs.existsSync(this.filePath)) {
        const raw = fs.readFileSync(this.filePath, 'utf-8');
        const parsed = JSON.parse(raw) as Partial<PersistedState>;
        return {
          ...defaults,
          ...parsed,
          settings: {
            ...defaults.settings,
            ...(parsed.settings || {}),
            enabledStrategies: {
              ...defaults.settings.enabledStrategies,
              ...(parsed.settings?.enabledStrategies || {}),
            },
            timeframes: {
              ...defaults.settings.timeframes,
              ...(parsed.settings?.timeframes || {}),
            },
            explosionConfig: {
              ...defaults.settings.explosionConfig,
              ...(parsed.settings?.explosionConfig || {}),
            },
            telegram: {
              ...defaults.settings.telegram,
              ...(parsed.settings?.telegram || {}),
              highReliabilityOnly:
                parsed.settings?.telegram?.highReliabilityOnly ?? true,
              enabledStrategies: {
                ...defaults.settings.telegram.enabledStrategies,
                ...(parsed.settings?.telegram?.enabledStrategies || {}),
              },
              format: {
                ...DEFAULT_TELEGRAM_FORMAT,
                ...(parsed.settings?.telegram?.format || {}),
              },
            },
          },
          telegramStats: {
            ...defaults.telegramStats,
            ...(parsed.telegramStats || {}),
          },
          trackedSignals: Array.isArray(parsed.trackedSignals)
            ? parsed.trackedSignals
            : [],
        };
      }
    } catch {
      // Fall back to clean defaults if state file is corrupted
    }
    return defaults;
  }

  private persist(): void {
    try {
      const dir = path.dirname(this.filePath);
      if (!fs.existsSync(dir)) {
        fs.mkdirSync(dir, { recursive: true });
      }
      const tmpPath = `${this.filePath}.tmp`;
      fs.writeFileSync(tmpPath, JSON.stringify(this.state, null, 2), 'utf-8');
      fs.renameSync(tmpPath, this.filePath);
    } catch {
      // Ignore write errors on read-only filesystems without crashing
    }
  }

  getSettings(): ScannerSettings {
    return structuredClone(this.state.settings);
  }

  updateSettings(patch: Partial<ScannerSettings>): ScannerSettings {
    const cur = this.state.settings;
    this.state.settings = {
      ...cur,
      ...patch,
      enabledStrategies: {
        ...cur.enabledStrategies,
        ...(patch.enabledStrategies || {}),
      },
      timeframes: {
        ...cur.timeframes,
        ...(patch.timeframes || {}),
      },
      explosionConfig: {
        ...cur.explosionConfig,
        ...(patch.explosionConfig || {}),
      },
      telegram: {
        ...cur.telegram,
        ...(patch.telegram || {}),
        enabledStrategies: {
          ...cur.telegram.enabledStrategies,
          ...(patch.telegram?.enabledStrategies || {}),
        },
        format: {
          ...DEFAULT_TELEGRAM_FORMAT,
          ...(cur.telegram.format || {}),
          ...(patch.telegram?.format || {}),
        },
      },
    };
    this.persist();
    return this.getSettings();
  }

  resetSettings(options?: { preserveTelegramConnection?: boolean }): ScannerSettings {
    const preserveTg = options?.preserveTelegramConnection !== false;
    const prevChatId = this.state.settings.telegram.chatId;
    const prevEnabled = this.state.settings.telegram.enabled;
    const fresh = createDefaultSettings();
    if (preserveTg) {
      fresh.telegram.chatId = prevChatId;
      fresh.telegram.enabled = prevEnabled;
    }
    this.state.settings = fresh;
    this.state.dedupMap = {};
    this.persist();
    return this.getSettings();
  }

  getAlertLogs(): AlertLogEntry[] {
    return [...this.state.alertLogs];
  }

  addAlertLog(entry: AlertLogEntry): void {
    this.state.alertLogs.unshift(entry);
    if (this.state.alertLogs.length > 500) {
      this.state.alertLogs.length = 500;
    }
    this.persist();
  }

  clearAlertLogs(): void {
    this.state.alertLogs = [];
    this.persist();
  }

  getDedupRecord(key: string): DedupRecord | undefined {
    return this.state.dedupMap[key];
  }

  setDedupRecord(key: string, record: DedupRecord): void {
    this.state.dedupMap[key] = record;
    this.persist();
  }

  clearDedupMap(): void {
    this.state.dedupMap = {};
    this.persist();
  }

  getHourlySentTimestamps(now = Date.now()): number[] {
    const cutoff = now - 3_600_000;
    this.state.hourlySentTimestamps = this.state.hourlySentTimestamps.filter(
      (ts) => ts >= cutoff
    );
    return this.state.hourlySentTimestamps;
  }

  recordSentTimestamp(ts = Date.now()): void {
    this.getHourlySentTimestamps(ts);
    this.state.hourlySentTimestamps.push(ts);
    this.persist();
  }

  getWatchlist(): string[] {
    return [...this.state.watchlist];
  }

  toggleWatchlist(symbol: string): string[] {
    const norm = symbol.trim().toUpperCase();
    const idx = this.state.watchlist.indexOf(norm);
    if (idx >= 0) {
      this.state.watchlist.splice(idx, 1);
    } else {
      this.state.watchlist.unshift(norm);
    }
    this.persist();
    return this.getWatchlist();
  }

  getSignalHistory(): SignalHistoryEntry[] {
    return [...this.state.signalHistory];
  }

  addSignalHistory(entry: SignalHistoryEntry): void {
    this.state.signalHistory.unshift(entry);
    if (this.state.signalHistory.length > 500) {
      this.state.signalHistory.length = 500;
    }
    this.persist();
  }

  getTelegramStats() {
    return { ...this.state.telegramStats };
  }

  setTelegramSuccess(ts: number): void {
    this.state.telegramStats.lastSuccessAt = ts;
    this.state.telegramStats.lastError = null;
    this.persist();
  }

  setTelegramError(err: string): void {
    this.state.telegramStats.lastError = err;
    this.persist();
  }

  isSchedulerPaused(): boolean {
    return this.state.schedulerPaused;
  }

  setSchedulerPaused(paused: boolean): void {
    this.state.schedulerPaused = paused;
    this.persist();
  }

  getTrackedSignals(): TrackedSignalRecord[] {
    return [...this.state.trackedSignals];
  }

  upsertTrackedSignal(record: TrackedSignalRecord): void {
    const idx = this.state.trackedSignals.findIndex((r) => r.id === record.id);
    if (idx >= 0) {
      this.state.trackedSignals[idx] = record;
    } else {
      this.state.trackedSignals.unshift(record);
      if (this.state.trackedSignals.length > 250) {
        this.state.trackedSignals.length = 250;
      }
    }
    this.persist();
  }

  registerTrackedSignal(input: {
    symbol: string;
    baseAsset: string;
    strategy: StrategyId;
    timeframe: TrackedSignalRecord['timeframe'];
    source: TrackedSignalSource;
    score: number;
    reliabilityScore: number;
    alertType: string;
    alertTypeAr: string;
    entryPrice: number;
    stopLoss: number;
    tp1: number;
    tp2: number;
    tp3: number;
    riskRewardRatio: number;
    currentPrice?: number;
    telegramMessageId?: number;
  }): TrackedSignalRecord {
    const now = Date.now();
    const sym = input.symbol.trim().toUpperCase();
    const livePrice =
      input.currentPrice && input.currentPrice > 0
        ? input.currentPrice
        : input.entryPrice;

    // Prevent duplicate active tracking for the same symbol within 4 hours;
    // upgrade scanner record to 'telegram' with telegramMessageId if dispatched
    const existingIdx = this.state.trackedSignals.findIndex(
      (r) =>
        r.symbol === sym &&
        !r.closedAt &&
        now - r.createdAt < 4 * 3_600_000
    );

    if (existingIdx >= 0) {
      const existing = this.state.trackedSignals[existingIdx];
      const upgraded: TrackedSignalRecord = {
        ...existing,
        source:
          input.source === 'telegram' || existing.source === 'telegram'
            ? 'telegram'
            : 'scanner',
        telegramMessageId:
          input.telegramMessageId ?? existing.telegramMessageId,
        alertType:
          input.source === 'telegram' ? input.alertType : existing.alertType,
        alertTypeAr:
          input.source === 'telegram' ? input.alertTypeAr : existing.alertTypeAr,
        score: Math.max(existing.score, input.score),
        reliabilityScore: Math.max(
          existing.reliabilityScore,
          input.reliabilityScore
        ),
        updatedAt: now,
      };
      this.state.trackedSignals[existingIdx] = upgraded;
      this.persist();
      return upgraded;
    }

    const pnlPct =
      input.entryPrice > 0
        ? Number((((livePrice - input.entryPrice) / input.entryPrice) * 100).toFixed(2))
        : 0;
    const highest = Math.max(input.entryPrice, livePrice);
    const lowest = Math.min(input.entryPrice, livePrice);

    const record: TrackedSignalRecord = {
      id: `trk-${sym}-${input.strategy}-${now}`,
      symbol: sym,
      baseAsset: input.baseAsset || sym.replace(/USDT$/, ''),
      strategy: input.strategy,
      timeframe: input.timeframe,
      source: input.source,
      score: input.score,
      reliabilityScore: input.reliabilityScore,
      alertType: input.alertType,
      alertTypeAr: input.alertTypeAr,
      entryPrice: input.entryPrice,
      stopLoss: input.stopLoss,
      tp1: input.tp1,
      tp2: input.tp2,
      tp3: input.tp3,
      riskRewardRatio: input.riskRewardRatio,
      currentPrice: livePrice,
      highestPrice: highest,
      lowestPrice: lowest,
      currentPnlPct: pnlPct,
      maxGainPct: Math.max(0, pnlPct),
      status: 'active',
      telegramMessageId: input.telegramMessageId,
      createdAt: now,
      updatedAt: now,
    };

    this.state.trackedSignals.unshift(record);
    if (this.state.trackedSignals.length > 250) {
      this.state.trackedSignals.length = 250;
    }
    this.persist();
    return record;
  }

  clearTrackedSignals(): void {
    this.state.trackedSignals = [];
    this.persist();
  }
}

export const storage = new StateStorage();
