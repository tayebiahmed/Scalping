import fs from 'fs';
import path from 'path';
import type {
  AlertLogEntry,
  ScannerSettings,
  SignalHistoryEntry,
  StrategyId,
  TelegramMessageFormatSettings,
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
}

export const storage = new StateStorage();
