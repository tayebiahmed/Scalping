import fs from 'fs';
import os from 'os';
import path from 'path';
import {
  closePaperPositionManually,
  createInitialPaperPortfolio,
  DEFAULT_PAPER_CONFIG,
  openPaperPosition,
  type OpenPaperTradeInput,
} from '../src/engine/paperTrading.ts';
import type {
  AdaptiveIntelligenceState,
  AlertLogEntry,
  PaperPortfolioConfig,
  PaperPortfolioState,
  QuantIntelligencePersistedState,
  ScannerSettings,
  SignalHistoryEntry,
  StrategyId,
  StrategyLabExperiment,
  TelegramRecipient,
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
  paperPortfolio: PaperPortfolioState;
  telegramStats: {
    lastSuccessAt: number | null;
    lastError: string | null;
  };
  telegramBotToken?: string;
  binanceCredentials?: {
    apiKey: string;
    apiSecret: string;
    testnet: boolean;
  };
  schedulerPaused: boolean;
  quantIntelligence?: QuantIntelligencePersistedState;
}

export function maskTelegramToken(token: string | undefined): string | null {
  const clean = token?.trim();
  if (!clean) return null;
  if (clean.length <= 12) return '****';
  return `${clean.slice(0, 6)}***...${clean.slice(-4)}`;
}

export function maskBinanceKey(key: string | undefined): string | null {
  const clean = key?.trim();
  if (!clean) return null;
  if (clean.length <= 8) return '****';
  return `${clean.slice(0, 4)}...${clean.slice(-4)}`;
}

function normalizeRecipientsList(raw: unknown): TelegramRecipient[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const out: TelegramRecipient[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const obj = item as Partial<TelegramRecipient>;
    const chatId = String(obj.chatId || '').trim();
    if (!chatId || seen.has(chatId)) continue;
    seen.add(chatId);
    out.push({
      id:
        typeof obj.id === 'string' && obj.id.trim()
          ? obj.id.trim().slice(0, 64)
          : `rcp-${chatId}`,
      chatId,
      label:
        typeof obj.label === 'string' && obj.label.trim()
          ? obj.label.trim().slice(0, 48)
          : chatId,
      enabled: obj.enabled !== false,
      addedAt:
        typeof obj.addedAt === 'number' && Number.isFinite(obj.addedAt)
          ? obj.addedAt
          : Date.now(),
    });
    if (out.length >= 50) break;
  }
  return out;
}

import {
  createDefaultSettings,
  DEFAULT_ENABLED_STRATEGIES,
  DEFAULT_EXCLUDED_ASSETS,
  DEFAULT_PRE_EXPLOSION_WEIGHTS,
  DEFAULT_TELEGRAM_FORMAT,
} from '../src/engine/defaultSettings.ts';

export {
  createDefaultSettings,
  DEFAULT_ENABLED_STRATEGIES,
  DEFAULT_EXCLUDED_ASSETS,
  DEFAULT_PRE_EXPLOSION_WEIGHTS,
  DEFAULT_TELEGRAM_FORMAT,
};

const DATA_DIR = process.env.VERCEL
  ? path.join(os.tmpdir(), 'cryptoscanner-data')
  : path.resolve(process.cwd(), 'data');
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
      paperPortfolio: createInitialPaperPortfolio(),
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
        const parsedPaper = parsed.paperPortfolio;
        const mergedPaper: PaperPortfolioState = parsedPaper
          ? {
              config: {
                ...DEFAULT_PAPER_CONFIG,
                ...(parsedPaper.config || {}),
              },
              cashBalanceUsd:
                typeof parsedPaper.cashBalanceUsd === 'number'
                  ? parsedPaper.cashBalanceUsd
                  : DEFAULT_PAPER_CONFIG.startingBalanceUsd,
              positions: Array.isArray(parsedPaper.positions)
                ? parsedPaper.positions
                : [],
              equityHistory:
                Array.isArray(parsedPaper.equityHistory) &&
                parsedPaper.equityHistory.length > 0
                  ? parsedPaper.equityHistory
                  : defaults.paperPortfolio.equityHistory,
              updatedAt:
                typeof parsedPaper.updatedAt === 'number'
                  ? parsedPaper.updatedAt
                  : Date.now(),
            }
          : defaults.paperPortfolio;

        return {
          ...defaults,
          ...parsed,
          settings: {
            ...defaults.settings,
            ...(parsed.settings || {}),
            btcGuardEnabled: parsed.settings?.btcGuardEnabled ?? true,
            enableUnusualVolumeTelegram:
              typeof parsed.settings?.enableUnusualVolumeTelegram === 'boolean'
                ? parsed.settings.enableUnusualVolumeTelegram
                : true,
            preExplosionWeights: {
              ...DEFAULT_PRE_EXPLOSION_WEIGHTS,
              ...(parsed.settings?.preExplosionWeights || {}),
            },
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
              chatId:
                parsed.settings?.telegram?.chatId?.trim() ||
                (process.env.TELEGRAM_DEFAULT_CHAT_ID || '').trim() ||
                '',
              recipients: normalizeRecipientsList(
                parsed.settings?.telegram?.recipients
              ),
              highReliabilityOnly:
                parsed.settings?.telegram?.highReliabilityOnly ?? true,
              preBreakoutOnlyMode:
                parsed.settings?.telegram?.preBreakoutOnlyMode ?? false,
              alertOnPreBreakout:
                parsed.settings?.telegram?.alertOnPreBreakout ?? true,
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
          paperPortfolio: mergedPaper,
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
    const envDefaultChatId = (process.env.TELEGRAM_DEFAULT_CHAT_ID || '').trim();
    if (!defaults.settings.telegram.chatId && envDefaultChatId) {
      defaults.settings.telegram.chatId = envDefaultChatId;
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
      btcGuardEnabled:
        patch.btcGuardEnabled !== undefined
          ? patch.btcGuardEnabled
          : (cur.btcGuardEnabled ?? true),
      enableUnusualVolumeTelegram:
        patch.enableUnusualVolumeTelegram !== undefined
          ? Boolean(patch.enableUnusualVolumeTelegram)
          : (cur.enableUnusualVolumeTelegram ?? true),
      preExplosionWeights: {
        ...DEFAULT_PRE_EXPLOSION_WEIGHTS,
        ...(cur.preExplosionWeights || {}),
        ...(patch.preExplosionWeights || {}),
      },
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
        recipients:
          patch.telegram?.recipients !== undefined
            ? normalizeRecipientsList(patch.telegram.recipients)
            : normalizeRecipientsList(cur.telegram.recipients),
        preBreakoutOnlyMode:
          patch.telegram?.preBreakoutOnlyMode !== undefined
            ? patch.telegram.preBreakoutOnlyMode
            : (cur.telegram.preBreakoutOnlyMode ?? false),
        alertOnPreBreakout:
          patch.telegram?.alertOnPreBreakout !== undefined
            ? patch.telegram.alertOnPreBreakout
            : (cur.telegram.alertOnPreBreakout ?? true),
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

  getCustomTelegramToken(): string | undefined {
    const t = this.state.telegramBotToken?.trim();
    return t ? t : undefined;
  }

  setCustomTelegramToken(token: string | null): void {
    const clean = token?.trim();
    if (clean) {
      this.state.telegramBotToken = clean;
    } else {
      delete this.state.telegramBotToken;
    }
    this.persist();
  }

  getTelegramTokenMeta(): {
    configured: boolean;
    source: 'custom' | 'env' | 'none';
    masked: string | null;
  } {
    const custom = this.getCustomTelegramToken();
    if (custom) {
      return {
        configured: true,
        source: 'custom',
        masked: maskTelegramToken(custom),
      };
    }
    const env = process.env.TELEGRAM_BOT_TOKEN?.trim();
    if (env) {
      return {
        configured: true,
        source: 'env',
        masked: maskTelegramToken(env),
      };
    }
    return {
      configured: false,
      source: 'none',
      masked: null,
    };
  }

  getBinanceCredentials(): { apiKey: string; apiSecret: string; testnet: boolean } | undefined {
    const creds = this.state.binanceCredentials;
    if (creds?.apiKey && creds?.apiSecret) {
      return {
        apiKey: creds.apiKey.trim(),
        apiSecret: creds.apiSecret.trim(),
        testnet: Boolean(creds.testnet),
      };
    }
    return undefined;
  }

  setBinanceCredentials(creds: { apiKey: string; apiSecret: string; testnet?: boolean } | null): void {
    if (creds && creds.apiKey?.trim() && creds.apiSecret?.trim()) {
      this.state.binanceCredentials = {
        apiKey: creds.apiKey.trim(),
        apiSecret: creds.apiSecret.trim(),
        testnet: Boolean(creds.testnet),
      };
    } else {
      delete this.state.binanceCredentials;
    }
    this.persist();
  }

  getBinanceCredentialsMeta(): {
    configured: boolean;
    source: 'custom' | 'env' | 'none';
    maskedKey: string | null;
    testnet: boolean;
  } {
    const custom = this.getBinanceCredentials();
    if (custom) {
      return {
        configured: true,
        source: 'custom',
        maskedKey: maskBinanceKey(custom.apiKey),
        testnet: custom.testnet,
      };
    }
    const envKey = (process.env.BINANCE_API_KEY || '').trim();
    const envSecret = (process.env.BINANCE_API_SECRET || '').trim();
    const testnet = (process.env.BINANCE_USE_TESTNET || '').trim().toLowerCase() === 'true';
    if (envKey && envSecret) {
      return {
        configured: true,
        source: 'env',
        maskedKey: maskBinanceKey(envKey),
        testnet,
      };
    }
    return {
      configured: false,
      source: 'none',
      maskedKey: null,
      testnet: false,
    };
  }

  resetSettings(options?: { preserveTelegramConnection?: boolean }): ScannerSettings {
    const preserveTg = options?.preserveTelegramConnection !== false;
    const prevChatId = this.state.settings.telegram.chatId;
    const prevEnabled = this.state.settings.telegram.enabled;
    const prevRecipients = normalizeRecipientsList(
      this.state.settings.telegram.recipients
    );
    const fresh = createDefaultSettings();
    if (preserveTg) {
      fresh.telegram.chatId = prevChatId;
      fresh.telegram.enabled = prevEnabled;
      fresh.telegram.recipients = prevRecipients;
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
    telegramMessageIdsByChat?: Record<string, number>;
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
      const mergedChatIds =
        existing.telegramMessageIdsByChat || input.telegramMessageIdsByChat
          ? {
              ...(existing.telegramMessageIdsByChat || {}),
              ...(input.telegramMessageIdsByChat || {}),
            }
          : undefined;
      const upgraded: TrackedSignalRecord = {
        ...existing,
        source:
          input.source === 'telegram' || existing.source === 'telegram'
            ? 'telegram'
            : 'scanner',
        telegramMessageId:
          input.telegramMessageId ?? existing.telegramMessageId,
        telegramMessageIdsByChat: mergedChatIds,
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
      telegramMessageIdsByChat: input.telegramMessageIdsByChat,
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

  getPaperPortfolio(): PaperPortfolioState {
    return structuredClone(this.state.paperPortfolio);
  }

  savePaperPortfolio(next: PaperPortfolioState): PaperPortfolioState {
    this.state.paperPortfolio = next;
    this.persist();
    return this.getPaperPortfolio();
  }

  openPaperTrade(input: OpenPaperTradeInput) {
    const res = openPaperPosition(this.state.paperPortfolio, input);
    if (res.ok) {
      this.state.paperPortfolio = res.portfolio;
      this.persist();
    }
    return res;
  }

  closePaperTrade(positionId: string, exitPriceOverride?: number) {
    const res = closePaperPositionManually(
      this.state.paperPortfolio,
      positionId,
      exitPriceOverride
    );
    if (res.ok) {
      this.state.paperPortfolio = res.portfolio;
      this.persist();
    }
    return res;
  }

  updatePaperConfig(patch: Partial<PaperPortfolioConfig>): PaperPortfolioState {
    this.state.paperPortfolio = {
      ...this.state.paperPortfolio,
      config: {
        ...this.state.paperPortfolio.config,
        ...patch,
      },
      updatedAt: Date.now(),
    };
    this.persist();
    return this.getPaperPortfolio();
  }

  resetPaperPortfolio(configOverride?: Partial<PaperPortfolioConfig>): PaperPortfolioState {
    const nextCfg = {
      ...this.state.paperPortfolio.config,
      ...(configOverride || {}),
    };
    this.state.paperPortfolio = createInitialPaperPortfolio(nextCfg);
    this.persist();
    return this.getPaperPortfolio();
  }

  getQuantIntelligence(): QuantIntelligencePersistedState {
    if (this.state.quantIntelligence) {
      return structuredClone(this.state.quantIntelligence);
    }
    return {
      experiments: [],
      adaptiveState: {
        version: 1,
        lastEvaluatedAt: Date.now(),
        lastAppliedAt: null,
        mode: 'bounded_supervised',
        adjustments: [],
        learnedLessons: [],
        auditTrail: [],
      },
    };
  }

  addQuantExperiment(exp: StrategyLabExperiment): QuantIntelligencePersistedState {
    const cur = this.getQuantIntelligence();
    cur.experiments = [exp, ...cur.experiments].slice(0, 30);
    this.state.quantIntelligence = cur;
    this.persist();
    return this.getQuantIntelligence();
  }

  updateAdaptiveState(nextAdaptive: AdaptiveIntelligenceState): QuantIntelligencePersistedState {
    const cur = this.getQuantIntelligence();
    cur.adaptiveState = nextAdaptive;
    this.state.quantIntelligence = cur;
    this.persist();
    return this.getQuantIntelligence();
  }
}

export const storage = new StateStorage();
