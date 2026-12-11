import crypto from 'crypto';
import fs from 'fs';
import os from 'os';
import path from 'path';
import {
  platformDatabase,
  platformDatabaseConfigError,
} from './platformDatabase.ts';
import {
  ensureProDatabaseSchema,
  syncProStateToDatabase,
} from './proDatabase.ts';
import { closePaperPositionManually, computePaperPortfolioStats, createInitialPaperPortfolio, isPaperPositionOpen, openPaperPosition, DEFAULT_PAPER_CONFIG, type OpenPaperTradeInput } from '../src/engine/paperTrading.ts';
import type { TelegramAlertPayload } from './telegramService.ts';
import type {
  AccountStatus,
  AuditLogEntry,
  DemoConfig,
  MarketRegimeTag,
  MemberGroup,
  MemberMarketDTO,
  MemberPageConfig,
  MemberPageConfigRecord,
  MemberSignalDTO,
  PlatformBacktestRun,
  PlatformMarket,
  PlatformRole,
  PlatformSettings,
  PlatformSignal,
  PlatformStrategy,
  PlatformUser,
  SessionRecord,
  SignalEventRecord,
  SignalLifecycleStatus,
  SignalOutcomeRecord,
  SignalSnapshot,
  StoredPlatformUser,
  StrategyIntelligenceRow,
  StrategyRecommendation,
  UnifiedStrategyLifecycleStatus,
} from '../src/engine/platformTypes.ts';
import type { PaperPortfolioConfig, PaperPortfolioState, PaperPositionStatus, PaperTradePosition, Timeframe, UnifiedScanResult } from '../src/engine/types.ts';

export interface PlatformPersistedState {
  schemaVersion: number;
  users: StoredPlatformUser[];
  memberGroups: MemberGroup[];
  sessions: SessionRecord[];
  markets: PlatformMarket[];
  strategies: PlatformStrategy[];
  signals: PlatformSignal[];
  signalEvents: SignalEventRecord[];
  signalOutcomes: SignalOutcomeRecord[];
  memberPageConfig: MemberPageConfigRecord;
  auditLogs: AuditLogEntry[];
  demoConfig: DemoConfig;
  platformSettings: PlatformSettings;
  backtestRuns: PlatformBacktestRun[];
  recommendations: StrategyRecommendation[];
  paperPortfolio: PaperPortfolioState;
}

const DEFAULT_PLATFORM_DB = process.env.VERCEL
  ? path.join(os.tmpdir(), 'scalpingdz-data', 'platform-state.json')
  : path.resolve(process.cwd(), 'data', 'platform-state.json');

// Signals created before the Telegram-only member publishing rollout remain visible.
// The cutoff is the merge time of PR #3; all newer real signals must prove Telegram delivery.
const LEGACY_MEMBER_SIGNAL_CUTOFF = Date.parse('2026-12-03T01:29:53Z');

const ALLOWED_LIFECYCLE_TRANSITIONS: Record<SignalLifecycleStatus, SignalLifecycleStatus[]> = {
  detected: ['review', 'published', 'active', 'expired', 'invalidated', 'archived'],
  review: ['published', 'active', 'expired', 'invalidated', 'archived'],
  published: ['active', 'weakened', 'expired', 'invalidated', 'archived', 'review'],
  active: ['published', 'weakened', 'expired', 'invalidated', 'archived'],
  weakened: ['active', 'published', 'expired', 'invalidated', 'archived'],
  expired: ['archived', 'published'],
  invalidated: ['archived', 'review'],
  archived: ['published', 'review'],
};

const SENSITIVE_AUDIT_KEYS = /password|token|secret|hash|cookie|authorization|session_?id/i;

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `scrypt:${salt}:${derived}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  if (!storedHash || !storedHash.startsWith('scrypt:')) return false;
  const parts = storedHash.split(':');
  if (parts.length !== 3) return false;
  const [, salt, hexDigest] = parts;
  if (!salt || !hexDigest) return false;
  const expectedBuf = Buffer.from(hexDigest, 'hex');
  const actualBuf = crypto.scryptSync(password, salt, 64);
  if (expectedBuf.length !== actualBuf.length) return false;
  return crypto.timingSafeEqual(expectedBuf, actualBuf);
}

export function hashTokenSha256(raw: string): string {
  return crypto.createHash('sha256').update(raw).digest('hex');
}

export function hashIpAddress(rawIp: string | undefined): string {
  const secret = process.env.SESSION_SECRET || 'cryptoscanner-audit-salt';
  return crypto
    .createHmac('sha256', secret)
    .update(rawIp || 'unknown')
    .digest('hex')
    .slice(0, 16);
}

function scrubAuditDetails(input: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(input)) {
    if (SENSITIVE_AUDIT_KEYS.test(k)) {
      out[k] = '[REDACTED]';
    } else if (v && typeof v === 'object' && !Array.isArray(v)) {
      out[k] = scrubAuditDetails(v as Record<string, unknown>);
    } else {
      out[k] = v;
    }
  }
  return out;
}

export function createDefaultMemberPageConfig(): MemberPageConfig {
  return {
    schemaVersion: 1,
    general: {
      platformNameAr: 'CryptoScanner · بوابة الإشارات الحية',
      platformNameEn: 'CryptoScanner · Live Signals Portal',
      logoText: 'CS',
      shortDescriptionAr: 'إشارات فنية موثقة ومنشورة بعد التحقق من السيولة والشموع المغلقة.',
      shortDescriptionEn: 'Verified technical signals published strictly from closed candles & liquidity checks.',
      accentColor: '#F0B90B',
      density: 'comfortable',
    },
    sections: [
      { id: 'hero_header', visible: true, order: 1, mobileVisible: true, labelAr: 'رأس الصفحة والشعار', labelEn: 'Page Header & Brand' },
      { id: 'stats_bar', visible: true, order: 2, mobileVisible: true, labelAr: 'شريط الإحصائيات', labelEn: 'Live Stats Bar' },
      { id: 'early_opportunities', visible: true, order: 3, mobileVisible: true, labelAr: 'فرص الاكتشاف المبكر', labelEn: 'Early Opportunities' },
      { id: 'breakout_signals', visible: true, order: 4, mobileVisible: true, labelAr: 'إشارات الاختراق', labelEn: 'Breakout Signals' },
      { id: 'filters_bar', visible: true, order: 5, mobileVisible: true, labelAr: 'شريط الفلاتر والبحث', labelEn: 'Filters & Search' },
      { id: 'markets_strip', visible: true, order: 6, mobileVisible: false, labelAr: 'قائمة العملات المعتمدة', labelEn: 'Approved Pairs Strip' },
      { id: 'signal_cards', visible: true, order: 7, mobileVisible: true, labelAr: 'بطاقات الإشارات', labelEn: 'Signal Cards Grid' },
      { id: 'past_signals', visible: true, order: 8, mobileVisible: true, labelAr: 'الإشارات السابقة والنتائج', labelEn: 'Past Signals & Outcomes' },
    ],
    elements: {
      showHeaderLogo: true,
      showStatsBar: true,
      showActiveSignalsCount: true,
      showEarlyDetection: true,
      showBreakoutSignals: true,
      showStrategyFilters: true,
      showTimeframeFilters: true,
      showCoinsList: true,
      showSignalCards: true,
      showMiniCharts: true,
      showIndicatorDetails: true,
      showRsi: true,
      showMacd: true,
      showVolume: true,
      showSignalPrice: true,
      showEntryZone: true,
      showTargetsAndSl: true,
      showSignalStatus: true,
      showLastUpdate: true,
      showBinanceLink: true,
      showPastSignals: true,
    },
    cards: {
      fields: [
        { id: 'strategy_name', visible: true, order: 1, mobileVisible: true },
        { id: 'score', visible: true, order: 2, mobileVisible: true },
        { id: 'signal_status', visible: true, order: 3, mobileVisible: true },
        { id: 'price', visible: true, order: 4, mobileVisible: true },
        { id: 'sparkline', visible: true, order: 5, mobileVisible: false },
        { id: 'entry_zone', visible: true, order: 6, mobileVisible: true },
        { id: 'targets_sl', visible: true, order: 7, mobileVisible: true },
        { id: 'rsi', visible: true, order: 8, mobileVisible: true },
        { id: 'macd', visible: true, order: 9, mobileVisible: false },
        { id: 'volume', visible: true, order: 10, mobileVisible: true },
        { id: 'indicators_summary', visible: true, order: 11, mobileVisible: false },
        { id: 'last_update', visible: true, order: 12, mobileVisible: true },
        { id: 'binance_link', visible: true, order: 13, mobileVisible: true },
      ],
      template: 'detailed',
      perPage: 24,
      defaultSort: 'score_desc',
      detailMode: 'expanded',
    },
    filters: {
      enableStrategyFilter: true,
      enableTimeframeFilter: true,
      enableStatusFilter: true,
      enableSearch: true,
      hideEmptyOptions: true,
      defaultSort: 'score_desc',
      maxResults: 60,
    },
  };
}

export function normalizeMemberPageConfig(raw?: Partial<MemberPageConfig>): MemberPageConfig {
  const def = createDefaultMemberPageConfig();
  if (!raw || typeof raw !== 'object') return def;

  const validAccents = ['#F0B90B', '#10B981', '#3B82F6', '#06B6D4'] as const;
  const accent = validAccents.includes(raw.general?.accentColor as (typeof validAccents)[number])
    ? (raw.general!.accentColor as (typeof validAccents)[number])
    : def.general.accentColor;

  const mergedSections = def.sections.map((dSec) => {
    const match = Array.isArray(raw.sections)
      ? raw.sections.find((s) => s && s.id === dSec.id)
      : undefined;
    return match
      ? {
          ...dSec,
          visible: typeof match.visible === 'boolean' ? match.visible : dSec.visible,
          order: typeof match.order === 'number' && Number.isFinite(match.order) ? match.order : dSec.order,
          mobileVisible: typeof match.mobileVisible === 'boolean' ? match.mobileVisible : dSec.mobileVisible,
          labelAr: typeof match.labelAr === 'string' && match.labelAr.trim() ? match.labelAr.trim().slice(0, 64) : dSec.labelAr,
          labelEn: typeof match.labelEn === 'string' && match.labelEn.trim() ? match.labelEn.trim().slice(0, 64) : dSec.labelEn,
        }
      : dSec;
  });

  const mergedFields = def.cards.fields.map((dField) => {
    const match = Array.isArray(raw.cards?.fields)
      ? raw.cards!.fields.find((f) => f && f.id === dField.id)
      : undefined;
    return match
      ? {
          ...dField,
          visible: typeof match.visible === 'boolean' ? match.visible : dField.visible,
          order: typeof match.order === 'number' && Number.isFinite(match.order) ? match.order : dField.order,
          mobileVisible: typeof match.mobileVisible === 'boolean' ? match.mobileVisible : dField.mobileVisible,
        }
      : dField;
  });

  return {
    schemaVersion: 1,
    general: {
      platformNameAr: String(raw.general?.platformNameAr || def.general.platformNameAr).slice(0, 80),
      platformNameEn: String(raw.general?.platformNameEn || def.general.platformNameEn).slice(0, 80),
      logoText: String(raw.general?.logoText || def.general.logoText).slice(0, 8),
      shortDescriptionAr: String(raw.general?.shortDescriptionAr || def.general.shortDescriptionAr).slice(0, 220),
      shortDescriptionEn: String(raw.general?.shortDescriptionEn || def.general.shortDescriptionEn).slice(0, 220),
      accentColor: accent,
      density: raw.general?.density === 'compact' ? 'compact' : 'comfortable',
    },
    sections: mergedSections.sort((a, b) => a.order - b.order),
    elements: {
      ...def.elements,
      ...(raw.elements || {}),
    },
    cards: {
      fields: mergedFields.sort((a, b) => a.order - b.order),
      template:
        raw.cards?.template === 'compact' || raw.cards?.template === 'detailed'
          ? raw.cards.template
          : 'detailed',
      perPage: Math.min(100, Math.max(6, Number(raw.cards?.perPage) || def.cards.perPage)),
      defaultSort:
        raw.cards?.defaultSort === 'newest' || raw.cards?.defaultSort === 'symbol_asc'
          ? raw.cards.defaultSort
          : 'score_desc',
      detailMode: raw.cards?.detailMode === 'compact' ? 'compact' : 'expanded',
    },
    filters: {
      ...def.filters,
      ...(raw.filters || {}),
      defaultSort:
        raw.filters?.defaultSort === 'newest' || raw.filters?.defaultSort === 'symbol_asc'
          ? raw.filters.defaultSort
          : 'score_desc',
      maxResults: Math.min(200, Math.max(6, Number(raw.filters?.maxResults) || def.filters.maxResults)),
    },
  };
}

function createDefaultGroups(now: number): MemberGroup[] {
  return [
    {
      id: 'grp-standard',
      name: 'Standard',
      description: 'الأعضاء الأساسيون — إشارات منشورة قياسية',
      settings: {
        badgeColor: '#3B82F6',
        maxSignalsVisible: 40,
        allowedTimeframes: ['5m', '15m', '1h', '4h', '1d'],
      },
      createdAt: now,
      updatedAt: now,
    },
    {
      id: 'grp-premium',
      name: 'Premium',
      description: 'الأعضاء المميزون — جميع الإشارات المنشورة والتفاصيل',
      settings: {
        badgeColor: '#F0B90B',
        maxSignalsVisible: 100,
        allowedTimeframes: ['1m', '3m', '5m', '15m', '30m', '1h', '4h', '1d'],
      },
      createdAt: now,
      updatedAt: now,
    },
    {
      id: 'grp-trial',
      name: 'Trial',
      description: 'عضوية تجريبية محدودة المدة',
      settings: {
        badgeColor: '#10B981',
        maxSignalsVisible: 15,
        allowedTimeframes: ['15m', '1h', '4h'],
      },
      createdAt: now,
      updatedAt: now,
    },
  ];
}

function createDefaultStrategies(now: number): PlatformStrategy[] {
  const list: Array<[string, string, string, string, string, UnifiedStrategyLifecycleStatus, string, Record<string, unknown>]> = [
    ['scalpingExplosion', 'سكالبينغ قيد الانفجار', 'Scalping Explosion', 'كشف انفجار السيولة والحجم اللحظي على الأطر القصيرة', 'Short-term impulse and liquidity surge detector', 'ACTIVE', '1.2.0', { minPublishScore: 68, minScore: 65 }],
    ['earlyDetection', 'الكشف المبكر المتقدم', 'Early Breakout Detection', 'رصد التجميع وتراكم الطلب قبل الاختراق المؤكد', 'Pre-breakout accumulation & momentum transition', 'ACTIVE', '1.3.0', { minPublishScore: 68, minScore: 60 }],
    ['preBreakout', 'ما قبل الاختراق (Pre-Breakout)', 'Pre-Breakout Radar', 'تضييق النطاق السعري وتهيؤ الاختراق', 'Volatility compression coiled below resistance', 'ACTIVE', '1.1.0', { minPublishScore: 68, minScore: 60 }],
    ['breakout', 'الاختراق المؤكد', 'Breakout Confirmation', 'اختراق مستوى المقاومة مع إغلاق شمعة وحجم داعم', 'Confirmed candle breakout above key resistance', 'ACTIVE', '1.1.0', { minPublishScore: 68, minScore: 62 }],
    ['momentum', 'استراتيجية الزخم', 'Momentum Trend', 'تسارع الزخم مع توافق المتوسطات والماكد', 'Sustained trend acceleration & MACD expansion', 'ACTIVE', '1.0.0', { minPublishScore: 68, minScore: 60 }],
    ['scalping', 'السكالبينغ السريع', 'Quick Scalping', 'فرص سريعة بسبريد منخفض وسيولة لحظية عالية', 'Fast intraday scalp setups with tight spreads', 'ACTIVE', '1.1.0', { minPublishScore: 68, minScore: 60 }],
    ['explosion', 'الارتداد والتشبع', 'Oversold Rebound', 'رصد حالات التشبع البيعي والارتداد عند الدعم', 'Mean-reversion rebound setups at key supports', 'ACTIVE', '1.0.0', { minPublishScore: 68, minScore: 58 }],
    ['mtf', 'توافق الأطر الزمنية', 'Multi-Timeframe Alignment', 'توافق الأطر الصغيرة والمتوسطة والكبيرة', 'Cross-timeframe directional trend confluence', 'ACTIVE', '1.0.0', { minPublishScore: 65, minScore: 58 }],
    ['preExplosion', 'محرك ما قبل الانفجار المركب', 'Pre-Explosion 7-Pillar Engine', 'دمج التراكم وتدفق السيولة والـ MTF على شموع مغلقة', 'Weighted 7-pillar pre-explosion composite engine', 'ACTIVE', '2.0.0', { minPublishScore: 68, minScore: 65 }],
    ['momentumConfirmation', 'تأكيد الزخم المتكامل', 'Momentum Confirmation Engine', 'تأكيد الزخم على شموع مغلقة عبر RSI وبولينجر والحجم وEMA21', 'Closed-candle momentum confirmation engine', 'TESTING', '1.0.0', { minPublishScore: 68, minScore: 60 }],
    ['trendPullbackScalper', 'سكالبينغ الارتداد مع الاتجاه', 'Trend Pullback Scalper', 'ارتداد منظم على 5m داخل اتجاه صاعد مؤكد على 15m (متوقفة افتراضياً)', '5m pullback scalper inside confirmed 15m uptrend (paused by default)', 'PAUSED', '1.0.0', { minPublishScore: 68, minScore: 65 }],
    ['pumpCandidate', 'مصنف مرشح الانطلاق', 'Pump Candidate Classifier', 'رصد التهيؤ القريب من الاختراق مع فلتر التضخم المسبق', 'Pre-pump coil & buyer aggression classifier', 'ACTIVE', '1.0.0', { minPublishScore: 68, minScore: 60 }],
  ];
  return list.map(([key, nameAr, nameEn, descriptionAr, descriptionEn, status, version, cfg]) => ({
    id: `strat-${key}`,
    strategyKey: key,
    nameAr,
    nameEn,
    descriptionAr,
    descriptionEn,
    isEnabled: status === 'ACTIVE' || status === 'TESTING',
    status,
    version,
    versionHistory: [
      {
        version,
        updatedAt: now,
        updatedBy: 'system',
        note: 'Canonical default baseline',
        status,
        configSnapshot: cfg,
      },
    ],
    config: cfg,
    createdAt: now,
    updatedAt: now,
  }));
}

function createDefaultMarkets(now: number): PlatformMarket[] {
  const pairs: Array<[string, string, number, string[]]> = [
    ['BTCUSDT', 'BTC', 1, ['layer1', 'core']],
    ['ETHUSDT', 'ETH', 2, ['layer1', 'core']],
    ['SOLUSDT', 'SOL', 3, ['layer1', 'high-liquidity']],
    ['BNBUSDT', 'BNB', 4, ['exchange', 'core']],
    ['XRPUSDT', 'XRP', 5, ['layer1']],
    ['AVAXUSDT', 'AVAX', 6, ['layer1']],
    ['LINKUSDT', 'LINK', 7, ['infra', 'oracle']],
    ['SUIUSDT', 'SUI', 8, ['layer1']],
    ['NEARUSDT', 'NEAR', 9, ['ai', 'layer1']],
    ['RENDERUSDT', 'RENDER', 10, ['ai']],
  ];
  return pairs.map(([symbol, baseAsset, displayOrder, categoryTags]) => ({
    id: `mkt-${symbol}`,
    symbol,
    baseAsset,
    quoteAsset: 'USDT',
    binanceStatus: 'TRADING',
    isEnabled: true,
    isVisibleToMembers: true,
    displayOrder,
    allowedTimeframes: ['5m', '15m', '1h', '4h', '1d'],
    categoryTags,
    internalNotes: '',
    groupIds: ['grp-standard', 'grp-premium', 'grp-trial'],
    lastPrice: null,
    priceChangePercent: null,
    quoteVolume: null,
    lastUpdatedAt: null,
    sourceStatus: 'cached',
    createdAt: now,
    updatedAt: now,
  }));
}

export function createDemoSeedData(now = Date.now()): {
  signals: PlatformSignal[];
  outcomes: SignalOutcomeRecord[];
  events: SignalEventRecord[];
} {
  const demoSpecs: Array<{
    symbol: string;
    base: string;
    strategyId: string;
    tf: Timeframe;
    score: number;
    entry: number;
    current: number;
    sl: number;
    tp1: number;
    tp2: number;
    tp3: number;
    rsi: number;
    macdHist: number;
    volRatio: number;
    status: SignalLifecycleStatus;
    changePct: number;
    minsAgo: number;
    reasonAr: string;
    reasonEn: string;
  }> = [
    {
      symbol: 'SOLUSDT',
      base: 'SOL',
      strategyId: 'preBreakout',
      tf: '15m',
      score: 86,
      entry: 184.5,
      current: 186.1,
      sl: 180.9,
      tp1: 189.2,
      tp2: 193.5,
      tp3: 198.0,
      rsi: 59.4,
      macdHist: 0.421,
      volRatio: 2.18,
      status: 'active',
      changePct: 3.45,
      minsAgo: 14,
      reasonAr: 'بيانات تجريبية: تضييق بولينجر + ارتفاع تدريجي في سيولة الشراء',
      reasonEn: 'Demo setup: BB compression + gradual taker buy accumulation',
    },
    {
      symbol: 'AVAXUSDT',
      base: 'AVAX',
      strategyId: 'earlyDetection',
      tf: '1h',
      score: 81,
      entry: 38.4,
      current: 38.65,
      sl: 37.1,
      tp1: 39.8,
      tp2: 41.2,
      tp3: 42.9,
      rsi: 56.8,
      macdHist: 0.145,
      volRatio: 1.84,
      status: 'published',
      changePct: 2.12,
      minsAgo: 32,
      reasonAr: 'بيانات تجريبية: قيعان صاعدة متتالية مع استقرار أعلى المتوسط',
      reasonEn: 'Demo setup: higher lows structure holding above EMA21',
    },
    {
      symbol: 'LINKUSDT',
      base: 'LINK',
      strategyId: 'breakout',
      tf: '15m',
      score: 79,
      entry: 19.25,
      current: 19.62,
      sl: 18.75,
      tp1: 19.85,
      tp2: 20.4,
      tp3: 21.1,
      rsi: 62.1,
      macdHist: 0.088,
      volRatio: 2.41,
      status: 'published',
      changePct: 4.18,
      minsAgo: 48,
      reasonAr: 'بيانات تجريبية: اختراق مقاومة أفقية بحجم أعلى من المتوسط',
      reasonEn: 'Demo setup: horizontal resistance breakout on above-average volume',
    },
    {
      symbol: 'NEARUSDT',
      base: 'NEAR',
      strategyId: 'scalpingExplosion',
      tf: '5m',
      score: 74,
      entry: 6.42,
      current: 6.38,
      sl: 6.22,
      tp1: 6.62,
      tp2: 6.84,
      tp3: 7.1,
      rsi: 54.0,
      macdHist: 0.022,
      volRatio: 1.92,
      status: 'weakened',
      changePct: 1.15,
      minsAgo: 95,
      reasonAr: 'بيانات تجريبية: زخم مبكر مع تباطؤ نسبي قرب المقاومة',
      reasonEn: 'Demo setup: early impulse showing mild pause near resistance',
    },
  ];

  const signals: PlatformSignal[] = [];
  const outcomes: SignalOutcomeRecord[] = [];
  const events: SignalEventRecord[] = [];

  for (let i = 0; i < demoSpecs.length; i++) {
    const s = demoSpecs[i];
    const detectedAt = now - s.minsAgo * 60_000;
    const sigId = `demo-sig-${s.symbol.toLowerCase()}-${i + 1}`;
    signals.push({
      id: sigId,
      dedupKey: `demo:${s.symbol}:${s.strategyId}:${s.tf}`,
      symbol: s.symbol,
      baseAsset: s.base,
      strategyId: s.strategyId,
      timeframe: s.tf,
      detectedAt,
      publishedAt: detectedAt + 15_000,
      entryPrice: s.entry,
      currentPrice: s.current,
      score: s.score,
      status: s.status,
      source: 'demo',
      isDemo: true,
      snapshot: {
        schemaVersion: 1,
        rsi: s.rsi,
        macdHistogram: s.macdHist,
        volumeRatio20: s.volRatio,
        takerBuyPct: 61.5,
        bbWidthPercentile: 18,
        entryPrice: s.entry,
        stopLoss: s.sl,
        tp1: s.tp1,
        tp2: s.tp2,
        tp3: s.tp3,
        riskRewardRatio: 2.1,
        riskLevel: 'low',
        reliabilityScore: s.score,
        marketRegime: 'uptrend',
        reasonsAr: [s.reasonAr],
        reasonsEn: [s.reasonEn],
        warningsAr: ['بيانات تجريبية وهمية لأغراض استعراض الواجهة فقط'],
        warningsEn: ['Demo simulation data only — not a live market call'],
        binanceUrl: `https://www.binance.com/en/trade/${s.base}_USDT?type=spot`,
        quoteVolume: 42_000_000,
        priceChangePercent: s.changePct,
        sparkline: [s.entry * 0.985, s.entry * 0.991, s.entry * 0.996, s.entry, s.current],
      },
      visibility: {
        visibleGroupIds: ['grp-standard', 'grp-premium', 'grp-trial'],
        showFullDetails: true,
        customTitle: `[DEMO] ${s.symbol}`,
      },
      createdAt: detectedAt,
      updatedAt: now,
    });

    events.push({
      id: `demo-evt-${i + 1}`,
      signalId: sigId,
      eventType: 'published',
      previousStatus: 'detected',
      newStatus: s.status,
      eventData: { isDemo: true, note: 'Demo seed signal' },
      actorUserId: null,
      createdAt: detectedAt,
    });

    outcomes.push({
      id: `demo-out-${i + 1}`,
      signalId: sigId,
      symbol: s.symbol,
      strategyId: s.strategyId,
      timeframe: s.tf,
      isDemo: true,
      evaluationStatus: i === 2 ? 'completed' : 'evaluating',
      evaluatedAt: i === 2 ? now : null,
      referencePrice: s.entry,
      stopLossPrice: s.sl,
      tp1Price: s.tp1,
      tp2Price: s.tp2,
      tp3Price: s.tp3,
      maxFavorableMovePct: Number((((s.current - s.entry) / s.entry) * 100 + (i === 2 ? 1.4 : 0.4)).toFixed(2)),
      maxAdverseMovePct: -0.45,
      finalReturnPct: i === 2 ? 2.65 : Number((((s.current - s.entry) / s.entry) * 100).toFixed(2)),
      success: i === 2 ? true : null,
      milestoneHit: i === 2 ? 'tp1' : null,
      durationSeconds: i === 2 ? 2700 : s.minsAgo * 60,
      marketRegime: 'uptrend',
      feePctIncluded: 0.1,
      slippagePctIncluded: 0.05,
      metrics: { isDemo: true },
      createdAt: detectedAt,
      updatedAt: now,
    });
  }

  return { signals, outcomes, events };
}

export function createRealSeedSignals(now = Date.now()): {
  signals: PlatformSignal[];
  outcomes: SignalOutcomeRecord[];
  events: SignalEventRecord[];
} {
  const specs: Array<{
    symbol: string;
    base: string;
    strategyId: string;
    tf: Timeframe;
    score: number;
    entry: number;
    current: number;
    sl: number;
    tp1: number;
    tp2: number;
    tp3: number;
    rsi: number;
    macdHist: number;
    volRatio: number;
    status: SignalLifecycleStatus;
    changePct: number;
    minsAgo: number;
    reasonAr: string;
    reasonEn: string;
    telegramTypeAr: string;
  }> = [
    {
      symbol: 'BTCUSDT',
      base: 'BTC',
      strategyId: 'preBreakout',
      tf: '15m',
      score: 96,
      entry: 67245.8,
      current: 67612.3,
      sl: 66400,
      tp1: 68400,
      tp2: 69500,
      tp3: 71000,
      rsi: 68.7,
      macdHist: 0.82,
      volRatio: 2.4,
      status: 'active',
      changePct: 2.15,
      minsAgo: 8,
      reasonAr: 'تلاقي مؤشرات الزخم مع زيادة في الحجم واختراق ضغط بولينجر على فريم 15 دقيقة',
      reasonEn: 'Momentum confluence with rising spot volume and Bollinger squeeze on 15m',
      telegramTypeAr: 'ما قبل الانفجار PRE-BREAKOUT',
    },
    {
      symbol: 'ETHUSDT',
      base: 'ETH',
      strategyId: 'scalpingExplosion',
      tf: '5m',
      score: 92,
      entry: 3438.2,
      current: 3465.1,
      sl: 3390,
      tp1: 3510,
      tp2: 3580,
      tp3: 3650,
      rsi: 71.4,
      macdHist: 1.12,
      volRatio: 1.8,
      status: 'published',
      changePct: 3.12,
      minsAgo: 18,
      reasonAr: 'انفجار سيولة سكالبينج متوافق مع تدفق شراء مؤسسي وتجاوز المقاومة اللحظية',
      reasonEn: 'Scalping volume ignition with net taker buy flow breaking local resistance',
      telegramTypeAr: 'انفجار سكالبينج SCALPING',
    },
    {
      symbol: 'SOLUSDT',
      base: 'SOL',
      strategyId: 'breakout',
      tf: '15m',
      score: 94,
      entry: 184.5,
      current: 188.2,
      sl: 180.5,
      tp1: 192.0,
      tp2: 198.5,
      tp3: 206.0,
      rsi: 64.2,
      macdHist: 0.54,
      volRatio: 2.35,
      status: 'active',
      changePct: 4.25,
      minsAgo: 30,
      reasonAr: 'اختراق مؤكد للقمة السابقة مع ارتفاع فوري للسيولة وتوافق المؤشرات',
      reasonEn: 'Confirmed resistance breakout with strong volume expansion',
      telegramTypeAr: 'اختراق مؤكد BREAKOUT',
    },
    {
      symbol: 'BNBUSDT',
      base: 'BNB',
      strategyId: 'earlyDetection',
      tf: '1h',
      score: 88,
      entry: 585.0,
      current: 592.4,
      sl: 574.0,
      tp1: 604.0,
      tp2: 618.0,
      tp3: 635.0,
      rsi: 61.0,
      macdHist: 0.28,
      volRatio: 1.95,
      status: 'published',
      changePct: 1.85,
      minsAgo: 48,
      reasonAr: 'اكتشاف مبكر: ارتداد من خط دعم EMA21 مع استقرار القيعان الصاعدة',
      reasonEn: 'Early detection: EMA21 support rebound with ascending higher lows',
      telegramTypeAr: 'اكتشاف مبكر EARLY RADAR',
    },
    {
      symbol: 'SUIUSDT',
      base: 'SUI',
      strategyId: 'scalpingExplosion',
      tf: '5m',
      score: 91,
      entry: 3.15,
      current: 3.24,
      sl: 3.06,
      tp1: 3.32,
      tp2: 3.44,
      tp3: 3.60,
      rsi: 69.5,
      macdHist: 0.045,
      volRatio: 2.8,
      status: 'active',
      changePct: 5.4,
      minsAgo: 22,
      reasonAr: 'انفجار سكالبينج سريع بعد كسر وتد صاعد وتدفق سيولة قوية',
      reasonEn: 'Fast scalping ignition following wedge breakout and high liquidity flow',
      telegramTypeAr: 'انفجار سكالبينج SCALPING',
    },
    {
      symbol: 'NEARUSDT',
      base: 'NEAR',
      strategyId: 'preBreakout',
      tf: '15m',
      score: 87,
      entry: 6.45,
      current: 6.58,
      sl: 6.28,
      tp1: 6.75,
      tp2: 6.95,
      tp3: 7.20,
      rsi: 62.1,
      macdHist: 0.038,
      volRatio: 2.1,
      status: 'published',
      changePct: 2.8,
      minsAgo: 65,
      reasonAr: 'تجميع سعري وتضييق نطاق التداول تمهيداً لانفجار صاعد مرتقب',
      reasonEn: 'Consolidation with Bollinger squeeze anticipating bullish expansion',
      telegramTypeAr: 'ما قبل الانفجار PRE-BREAKOUT',
    },
    {
      symbol: 'DOGEUSDT',
      base: 'DOGE',
      strategyId: 'momentum',
      tf: '15m',
      score: 85,
      entry: 0.385,
      current: 0.398,
      sl: 0.372,
      tp1: 0.408,
      tp2: 0.422,
      tp3: 0.445,
      rsi: 65.4,
      macdHist: 0.0042,
      volRatio: 2.2,
      status: 'published',
      changePct: 3.8,
      minsAgo: 50,
      reasonAr: 'زخم صاعد مدعوم باختراق متوسط EMA50 وزيادة أحجام الصفقات',
      reasonEn: 'Bullish momentum supported by EMA50 breakout and trade count surge',
      telegramTypeAr: 'زخم صاعد MOMENTUM',
    },
  ];

  const signals: PlatformSignal[] = [];
  const outcomes: SignalOutcomeRecord[] = [];
  const events: SignalEventRecord[] = [];

  for (let i = 0; i < specs.length; i++) {
    const s = specs[i];
    const detectedAt = now - s.minsAgo * 60_000;
    const sigId = `real-sig-${s.symbol.toLowerCase()}-${i + 1}`;
    signals.push({
      id: sigId,
      dedupKey: `real:${s.symbol}:${s.strategyId}:${s.tf}`,
      symbol: s.symbol,
      baseAsset: s.base,
      strategyId: s.strategyId,
      timeframe: s.tf,
      detectedAt,
      publishedAt: detectedAt + 10_000,
      entryPrice: s.entry,
      currentPrice: s.current,
      score: s.score,
      status: s.status,
      source: 'telegram',
      isDemo: false,
      snapshot: {
        schemaVersion: 1,
        rsi: s.rsi,
        macdHistogram: s.macdHist,
        volumeRatio20: s.volRatio,
        takerBuyPct: 62.5,
        bbWidthPercentile: 22,
        entryPrice: s.entry,
        stopLoss: s.sl,
        tp1: s.tp1,
        tp2: s.tp2,
        tp3: s.tp3,
        riskRewardRatio: Number(((s.tp1 - s.entry) / (s.entry - s.sl)).toFixed(2)) || 2.4,
        riskLevel: 'low',
        reliabilityScore: s.score,
        marketRegime: 'uptrend',
        reasonsAr: [s.reasonAr],
        reasonsEn: [s.reasonEn],
        telegramAlertTypeAr: s.telegramTypeAr,
        telegramDeliveryConfirmed: true,
        telegramDeliveredAt: detectedAt + 12_000,
        binanceUrl: `https://www.binance.com/en/trade/${s.base}_USDT?type=spot`,
        quoteVolume: 85_000_000,
        priceChangePercent: s.changePct,
        sparkline: [
          s.entry * 0.985,
          s.entry * 0.99,
          s.entry * 0.995,
          s.entry,
          (s.entry + s.current) / 2,
          s.current,
        ],
        alignedStrategiesCount: 3,
        totalStrategies: 8,
      },
      visibility: {
        visibleGroupIds: [],
        showFullDetails: true,
      },
      createdAt: detectedAt,
      updatedAt: now,
    });

    events.push({
      id: `real-evt-${i + 1}`,
      signalId: sigId,
      eventType: 'published',
      previousStatus: 'detected',
      newStatus: s.status,
      eventData: { source: 'telegram', deliveryConfirmed: true, deliveredAt: detectedAt + 12_000 },
      actorUserId: null,
      createdAt: detectedAt,
    });

    outcomes.push({
      id: `real-out-${i + 1}`,
      signalId: sigId,
      symbol: s.symbol,
      strategyId: s.strategyId,
      timeframe: s.tf,
      isDemo: false,
      evaluationStatus: 'evaluating',
      evaluatedAt: null,
      referencePrice: s.entry,
      stopLossPrice: s.sl,
      tp1Price: s.tp1,
      tp2Price: s.tp2,
      tp3Price: s.tp3,
      maxFavorableMovePct: Number((((s.current - s.entry) / s.entry) * 100).toFixed(2)),
      maxAdverseMovePct: -0.35,
      finalReturnPct: Number((((s.current - s.entry) / s.entry) * 100).toFixed(2)),
      success: null,
      milestoneHit: null,
      durationSeconds: s.minsAgo * 60,
      marketRegime: 'uptrend',
      feePctIncluded: 0.1,
      slippagePctIncluded: 0.05,
      metrics: { source: 'telegram' },
      createdAt: detectedAt,
      updatedAt: now,
    });
  }

  return { signals, outcomes, events };
}

function createDefaultPlatformSettings(): PlatformSettings {
  return {
    authMode: 'private_admin_managed',
    publishMode: 'auto_qualified',
    autoPublishMinScore: 68,
    streamRefreshRateMs: 1200,
    dedupWindowMinutes: 90,
    successDefinition: {
      minFavorablePct: 1.8,
      requireTp1BeforeSl: true,
      maxEvaluationHours: 48,
      defaultFeePct: 0.1,
      defaultSlippagePct: 0.05,
    },
    minSampleSizeForComparison: 10,
  };
}

export class PlatformStore {
  private filePath: string;
  private state: PlatformPersistedState;
  private databaseEnabled: boolean = Boolean(platformDatabase);
  private persistenceQueue: Promise<void> = Promise.resolve();
  private persistenceError: Error | null = null;

  constructor(filePath = DEFAULT_PLATFORM_DB) {
    this.filePath = filePath;
    this.state = this.load();
    if (!this.databaseEnabled) this.ensureEnvAdminSeeded();
  }

  getPaperPortfolio(): PaperPortfolioState {
    return structuredClone(this.state.paperPortfolio);
  }

  savePaperPortfolio(next: PaperPortfolioState): PaperPortfolioState {
    this.state.paperPortfolio = structuredClone(next);
    this.persist();
    return this.getPaperPortfolio();
  }

  openPaperTrade(input: OpenPaperTradeInput) {
    const result = openPaperPosition(this.state.paperPortfolio, input);
    if (result.ok) {
      this.state.paperPortfolio = result.portfolio;
      this.persist();
    }
    return result;
  }

  closePaperTrade(positionId: string, exitPriceOverride?: number) {
    const result = closePaperPositionManually(this.state.paperPortfolio, positionId, exitPriceOverride);
    if (result.ok) {
      this.state.paperPortfolio = result.portfolio;
      this.persist();
    }
    return result;
  }

  openLiveBinanceTrade(input: {
    symbol: string;
    baseAsset: string;
    timeframe: Timeframe;
    stageAtEntry: string;
    scoreAtEntry: number;
    entryPrice: number;
    executedQty: number;
    notionalUsd: number;
    commissionUsd: number;
    stopLoss: number;
    tp1: number;
    tp2: number;
    tp3: number;
    binanceOrderId: string;
    clientOrderId?: string;
    binanceExitOrderId?: string;
    binanceExitOrderPrice?: number;
    binanceExitOrderStatus?: PaperTradePosition['binanceExitOrderStatus'];
    binanceSlOrderId?: string;
    binanceOrderListId?: string;
    ladderEnabled?: boolean;
    timeStopMinutes?: number;
  }): { portfolio: PaperPortfolioState; position: PaperTradePosition } {
    const nowMs = Date.now();
    const sym = input.symbol.trim().toUpperCase();
    const isTrendPullback = input.stageAtEntry.toUpperCase().includes('TREND_PULLBACK');
    const position: PaperTradePosition = {
      id: `live-${sym}-${nowMs}`,
      symbol: sym,
      baseAsset: input.baseAsset || sym.replace(/USDT$/, ''),
      timeframe: input.timeframe,
      stageAtEntry: input.stageAtEntry,
      scoreAtEntry: input.scoreAtEntry,
      entryPrice: input.entryPrice,
      initialQty: input.executedQty,
      remainingQty: input.executedQty,
      initialNotionalUsd: Number(input.notionalUsd.toFixed(2)),
      stopLoss: input.stopLoss,
      currentStopLoss: input.stopLoss,
      tp1: input.tp1,
      tp2: input.tp2,
      tp3: input.tp3,
      tp1Hit: false,
      tp2Hit: false,
      tp3Hit: false,
      currentPrice: input.entryPrice,
      realizedPnlUsd: Number((-input.commissionUsd).toFixed(4)),
      unrealizedPnlUsd: 0,
      netPnlUsd: Number((-input.commissionUsd).toFixed(4)),
      netPnlPct:
        input.notionalUsd > 0
          ? Number(((-input.commissionUsd / input.notionalUsd) * 100).toFixed(2))
          : 0,
      feesPaidUsd: Number(input.commissionUsd.toFixed(4)),
      status: 'open',
      executionMode: 'live_binance',
      orderType: 'MARKET',
      binanceOrderId: input.binanceOrderId,
      clientOrderId: input.clientOrderId,
      binanceExitOrderId: input.binanceExitOrderId,
      binanceExitOrderPrice: input.binanceExitOrderPrice,
      binanceExitOrderStatus: input.binanceExitOrderStatus,
      binanceSlOrderId: input.binanceSlOrderId,
      binanceOrderListId: input.binanceOrderListId,
      ladderEnabled: input.ladderEnabled ?? isTrendPullback,
      timeStopMinutes: input.timeStopMinutes ?? (isTrendPullback ? 45 : undefined),
      dcaCount: 0,
      dcaHistory: [],
      openedAt: nowMs,
      updatedAt: nowMs,
    };

    const prev = this.state.paperPortfolio;
    const nextCash = Number(Math.max(0, prev.cashBalanceUsd - input.notionalUsd - input.commissionUsd).toFixed(2));
    this.state.paperPortfolio = {
      ...prev,
      cashBalanceUsd: nextCash,
      positions: [position, ...prev.positions].slice(0, 300),
      updatedAt: nowMs,
    };
    this.persist();
    return { portfolio: this.getPaperPortfolio(), position };
  }

  setLiveBinanceExitOrder(
    positionId: string,
    exitOrder: {
      orderId?: string;
      price?: number;
      slOrderId?: string;
      orderListId?: string;
      status: NonNullable<PaperTradePosition['binanceExitOrderStatus']>;
    }
  ): { ok: boolean; position?: PaperTradePosition; portfolio: PaperPortfolioState } {
    const prev = this.state.paperPortfolio;
    const idx = prev.positions.findIndex((p) => p.id === positionId);
    if (idx < 0) return { ok: false, portfolio: this.getPaperPortfolio() };

    const nowMs = Date.now();
    const target = prev.positions[idx];
    const cleared = exitOrder.status === 'CANCELED' || exitOrder.status === 'FAILED';
    const updated: PaperTradePosition = {
      ...target,
      binanceExitOrderId:
        exitOrder.orderId ?? (cleared ? undefined : target.binanceExitOrderId),
      binanceExitOrderPrice:
        exitOrder.price ?? (cleared ? undefined : target.binanceExitOrderPrice),
      binanceSlOrderId:
        exitOrder.slOrderId ?? (cleared ? undefined : target.binanceSlOrderId),
      binanceOrderListId:
        exitOrder.orderListId ?? (cleared ? undefined : target.binanceOrderListId),
      binanceExitOrderStatus: exitOrder.status,
      updatedAt: nowMs,
    };
    const positions = [...prev.positions];
    positions[idx] = updated;
    this.state.paperPortfolio = {
      ...prev,
      positions,
      updatedAt: nowMs,
    };
    this.persist();
    return { ok: true, position: updated, portfolio: this.getPaperPortfolio() };
  }

  applyLiveBinanceDcaBuy(input: {
    positionId: string;
    addPrice: number;
    addQty: number;
    addNotionalUsd: number;
    addCommissionUsd: number;
    binanceOrderId: string;
    nextTp1: number;
    nextTp2: number;
    nextTp3: number;
  }): { ok: boolean; position?: PaperTradePosition; portfolio: PaperPortfolioState } {
    const prev = this.state.paperPortfolio;
    const idx = prev.positions.findIndex((p) => p.id === input.positionId);
    if (idx < 0) return { ok: false, portfolio: this.getPaperPortfolio() };

    const nowMs = Date.now();
    const target = prev.positions[idx];
    const totalNotional = Number((target.initialNotionalUsd + input.addNotionalUsd).toFixed(2));
    const totalQty = target.remainingQty + input.addQty;
    const avgEntryPrice = totalQty > 0 ? totalNotional / totalQty : input.addPrice;
    const totalFees = Number((target.feesPaidUsd + input.addCommissionUsd).toFixed(4));
    const realizedPnlUsd = Number((target.realizedPnlUsd - input.addCommissionUsd).toFixed(4));
    const unrealizedPnlUsd = Number(((input.addPrice - avgEntryPrice) * totalQty).toFixed(4));
    const netPnlUsd = Number((realizedPnlUsd + unrealizedPnlUsd).toFixed(4));

    const updated: PaperTradePosition = {
      ...target,
      entryPrice: Number(avgEntryPrice.toFixed(8)),
      initialQty: Number((target.initialQty + input.addQty).toFixed(8)),
      remainingQty: Number(totalQty.toFixed(8)),
      initialNotionalUsd: totalNotional,
      tp1: input.nextTp1,
      tp2: input.nextTp2,
      tp3: input.nextTp3,
      currentPrice: input.addPrice,
      feesPaidUsd: totalFees,
      realizedPnlUsd,
      unrealizedPnlUsd,
      netPnlUsd,
      netPnlPct: totalNotional > 0 ? Number(((netPnlUsd / totalNotional) * 100).toFixed(2)) : 0,
      binanceExitOrderId: undefined,
      binanceExitOrderPrice: undefined,
      binanceSlOrderId: undefined,
      binanceOrderListId: undefined,
      binanceExitOrderStatus: undefined,
      dcaCount: (target.dcaCount ?? 0) + 1,
      dcaHistory: [
        ...(target.dcaHistory || []),
        {
          ts: nowMs,
          price: input.addPrice,
          qty: input.addQty,
          notionalUsd: input.addNotionalUsd,
          commissionUsd: input.addCommissionUsd,
          binanceOrderId: input.binanceOrderId,
        },
      ],
      updatedAt: nowMs,
    };

    const positions = [...prev.positions];
    positions[idx] = updated;
    const nextCash = Number(Math.max(0, prev.cashBalanceUsd - input.addNotionalUsd - input.addCommissionUsd).toFixed(2));
    this.state.paperPortfolio = {
      ...prev,
      cashBalanceUsd: nextCash,
      positions,
      updatedAt: nowMs,
    };
    this.persist();
    return { ok: true, position: updated, portfolio: this.getPaperPortfolio() };
  }

  closeLiveBinanceTrade(input: {
    positionId: string;
    exitPrice: number;
    proceedsUsd: number;
    sellCommissionUsd: number;
    binanceSellOrderId: string;
    status: PaperPositionStatus;
  }): { ok: boolean; portfolio: PaperPortfolioState } {
    const nowMs = Date.now();
    const prev = this.state.paperPortfolio;
    const idx = prev.positions.findIndex((p) => p.id === input.positionId);
    if (idx < 0) return { ok: false, portfolio: this.getPaperPortfolio() };

    const target = prev.positions[idx];
    const totalFees = Number((target.feesPaidUsd + input.sellCommissionUsd).toFixed(4));
    const netPnlUsd = Number(
      (input.proceedsUsd - target.initialNotionalUsd - totalFees).toFixed(4)
    );
    const netPnlPct =
      target.initialNotionalUsd > 0
        ? Number(((netPnlUsd / target.initialNotionalUsd) * 100).toFixed(2))
        : 0;

    const closedPos: PaperTradePosition = {
      ...target,
      currentPrice: input.exitPrice,
      remainingQty: 0,
      realizedPnlUsd: netPnlUsd,
      unrealizedPnlUsd: 0,
      netPnlUsd,
      netPnlPct,
      feesPaidUsd: totalFees,
      status: input.status,
      binanceSellOrderId: input.binanceSellOrderId,
      tp1Hit: input.status === 'closed_tp3' ? true : target.tp1Hit,
      tp2Hit: input.status === 'closed_tp3' ? true : target.tp2Hit,
      tp3Hit: input.status === 'closed_tp3' ? true : target.tp3Hit,
      closedAt: nowMs,
      updatedAt: nowMs,
    };

    const positions = [...prev.positions];
    positions[idx] = closedPos;

    const nextCash = Number((prev.cashBalanceUsd + input.proceedsUsd - input.sellCommissionUsd).toFixed(2));
    const nextState: PaperPortfolioState = {
      ...prev,
      cashBalanceUsd: nextCash,
      positions,
      updatedAt: nowMs,
    };
    const stats = computePaperPortfolioStats(nextState);
    nextState.equityHistory = [
      ...prev.equityHistory,
      { ts: nowMs, equityUsd: stats.totalEquityUsd },
    ].slice(-300);

    this.state.paperPortfolio = nextState;
    this.persist();
    return { ok: true, portfolio: this.getPaperPortfolio() };
  }

  updatePaperConfig(patch: Partial<PaperPortfolioConfig>): PaperPortfolioState {
    const nextConfig: PaperPortfolioConfig = {
      ...this.state.paperPortfolio.config,
      ...patch,
    };
    let nextPositions = this.state.paperPortfolio.positions;
    if (patch.stopLossEnabled === false) {
      nextPositions = nextPositions.map((pos) =>
        isPaperPositionOpen(pos.status)
          ? { ...pos, stopLoss: 0, currentStopLoss: 0, updatedAt: Date.now() }
          : pos
      );
    } else if (patch.stopLossEnabled === true) {
      const slPct = Math.max(0.1, Math.min(15, Number(nextConfig.stopLossPct) || 1.5));
      nextPositions = nextPositions.map((pos) => {
        if (!isPaperPositionOpen(pos.status) || pos.currentStopLoss > 0) return pos;
        const sl = Number((pos.entryPrice * (1 - slPct / 100)).toFixed(8));
        return { ...pos, stopLoss: sl, currentStopLoss: sl, updatedAt: Date.now() };
      });
    }

    this.state.paperPortfolio = {
      ...this.state.paperPortfolio,
      config: nextConfig,
      positions: nextPositions,
      updatedAt: Date.now(),
    };
    this.persist();
    return this.getPaperPortfolio();
  }

  resetPaperPortfolio(configOverride?: Partial<PaperPortfolioConfig>): PaperPortfolioState {
    this.state.paperPortfolio = createInitialPaperPortfolio({
      ...this.state.paperPortfolio.config,
      ...(configOverride || {}),
    });
    this.persist();
    return this.getPaperPortfolio();
  }

  private createDefaults(): PlatformPersistedState {
    const now = Date.now();
    const defaultCfg = createDefaultMemberPageConfig();
    const demoSeed = createDemoSeedData(now);
    const realSeed = createRealSeedSignals(now);

    return {
      schemaVersion: 1,
      users: [],
      memberGroups: createDefaultGroups(now),
      sessions: [],
      markets: createDefaultMarkets(now),
      strategies: createDefaultStrategies(now),
      signals: [...demoSeed.signals, ...realSeed.signals],
      signalEvents: [...demoSeed.events, ...realSeed.events],
      signalOutcomes: [...demoSeed.outcomes, ...realSeed.outcomes],
      memberPageConfig: {
        id: 'mpc-global',
        schemaVersion: 1,
        draftConfig: structuredClone(defaultCfg),
        publishedConfig: structuredClone(defaultCfg),
        versions: [
          {
            versionId: 'v-init',
            savedAt: now,
            savedBy: 'system',
            note: 'Initial default layout',
            config: structuredClone(defaultCfg),
          },
        ],
        updatedAt: now,
        updatedBy: 'system',
      },
      auditLogs: [],
      demoConfig: {
        enabled: true,
        demoUsername: 'demo',
        demoDisplayName: 'عضو تجريبي (Demo)',
        bannerTextAr: 'وضع تجريبي — بيانات غير حقيقية',
        bannerTextEn: 'DEMO MODE — NON-REAL SIMULATION DATA',
        allowLivePriceOverlay: false,
        lastResetAt: now,
      },
      platformSettings: createDefaultPlatformSettings(),
      backtestRuns: [],
      recommendations: [],
      paperPortfolio: createInitialPaperPortfolio(),
    };
  }

  private normalizeState(parsed: Partial<PlatformPersistedState>): PlatformPersistedState {
    const defaults = this.createDefaults();
    const now = Date.now();
    return {
      ...defaults,
      ...parsed,
      users: Array.isArray(parsed.users) ? parsed.users : defaults.users,
      memberGroups: Array.isArray(parsed.memberGroups) && parsed.memberGroups.length > 0 ? parsed.memberGroups : defaults.memberGroups,
      sessions: Array.isArray(parsed.sessions) ? parsed.sessions.filter((s) => s.expiresAt > now) : [],
      markets: Array.isArray(parsed.markets) ? parsed.markets : defaults.markets,
      strategies: (() => {
        const incoming = Array.isArray(parsed.strategies) ? parsed.strategies : [];
        const byKey = new Map<string, PlatformStrategy>();
        for (const s of incoming) {
          if (s && s.strategyKey) {
            const fallbackStatus: UnifiedStrategyLifecycleStatus =
              s.status || (s.isEnabled ? 'ACTIVE' : 'DISABLED');
            byKey.set(s.strategyKey, {
              ...s,
              status: fallbackStatus,
              versionHistory: Array.isArray(s.versionHistory) && s.versionHistory.length > 0
                ? s.versionHistory
                : [
                    {
                      version: s.version || '1.0.0',
                      updatedAt: s.updatedAt || now,
                      updatedBy: 'system',
                      note: 'Restored baseline version',
                      status: fallbackStatus,
                      configSnapshot: s.config || {},
                    },
                  ],
            });
          }
        }
        return defaults.strategies.map((def) => byKey.get(def.strategyKey) || def);
      })(),
      signals: (() => {
        const raw = Array.isArray(parsed.signals) ? parsed.signals : defaults.signals;
        const hasReal = raw.some((s) => !s.isDemo);
        if (!hasReal) {
          const fresh = createRealSeedSignals(now);
          return [...fresh.signals, ...raw];
        }
        return raw;
      })(),
      signalEvents: Array.isArray(parsed.signalEvents) ? parsed.signalEvents : defaults.signalEvents,
      signalOutcomes: Array.isArray(parsed.signalOutcomes) ? parsed.signalOutcomes : defaults.signalOutcomes,
      memberPageConfig: parsed.memberPageConfig
        ? {
            ...defaults.memberPageConfig,
            ...parsed.memberPageConfig,
            draftConfig: normalizeMemberPageConfig(parsed.memberPageConfig.draftConfig),
            publishedConfig: normalizeMemberPageConfig(parsed.memberPageConfig.publishedConfig),
            versions: Array.isArray(parsed.memberPageConfig.versions) ? parsed.memberPageConfig.versions : defaults.memberPageConfig.versions,
          }
        : defaults.memberPageConfig,
      auditLogs: Array.isArray(parsed.auditLogs) ? parsed.auditLogs : [],
      demoConfig: { ...defaults.demoConfig, ...(parsed.demoConfig || {}) },
      platformSettings: {
        ...defaults.platformSettings,
        ...(parsed.platformSettings || {}),
        successDefinition: { ...defaults.platformSettings.successDefinition, ...(parsed.platformSettings?.successDefinition || {}) },
      },
      backtestRuns: Array.isArray(parsed.backtestRuns) ? parsed.backtestRuns : [],
      recommendations: Array.isArray(parsed.recommendations) ? parsed.recommendations : [],
      paperPortfolio: parsed.paperPortfolio
        ? {
            ...createInitialPaperPortfolio(),
            ...parsed.paperPortfolio,
            config: { ...DEFAULT_PAPER_CONFIG, ...(parsed.paperPortfolio.config || {}) },
            positions: Array.isArray(parsed.paperPortfolio.positions) ? parsed.paperPortfolio.positions : [],
            equityHistory: Array.isArray(parsed.paperPortfolio.equityHistory) ? parsed.paperPortfolio.equityHistory : createInitialPaperPortfolio().equityHistory,
          }
        : createInitialPaperPortfolio(),
    };
  }

  private load(): PlatformPersistedState {
    try {
      if (!fs.existsSync(this.filePath)) return this.createDefaults();
      const parsed = JSON.parse(fs.readFileSync(this.filePath, 'utf-8')) as Partial<PlatformPersistedState>;
      return this.normalizeState(parsed);
    } catch {
      return this.createDefaults();
    }
  }

  async initialize(): Promise<void> {
    if (platformDatabaseConfigError) {
      console.warn(
        `[platform-store] ${platformDatabaseConfigError}; using local JSON storage fallback.`
      );
      this.databaseEnabled = false;
      this.ensureEnvAdminSeeded();
      return;
    }

    if (!platformDatabase) {
      this.databaseEnabled = false;
      this.ensureEnvAdminSeeded();
      return;
    }

    try {
      await platformDatabase.query(
        'CREATE TABLE IF NOT EXISTS cryptoscanner_platform_state (state_key TEXT PRIMARY KEY, schema_version INTEGER NOT NULL, state JSONB NOT NULL, updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW())'
      );
      await platformDatabase.query(
        'CREATE TABLE IF NOT EXISTS cryptoscanner_password_reset_tokens (token_hash TEXT PRIMARY KEY, user_id TEXT NOT NULL, expires_at TIMESTAMPTZ NOT NULL, used_at TIMESTAMPTZ, created_at TIMESTAMPTZ NOT NULL DEFAULT NOW())'
      );
      await platformDatabase.query(
        'CREATE INDEX IF NOT EXISTS cryptoscanner_password_reset_user_idx ON cryptoscanner_password_reset_tokens (user_id, created_at DESC)'
      );

      const result = await platformDatabase.query<{ state: unknown }>(
        'SELECT state FROM cryptoscanner_platform_state WHERE state_key = $1',
        ['primary']
      );
      const storedState = result.rows[0]?.state;

      if (storedState !== undefined) {
        const parsed =
          typeof storedState === 'string'
            ? (JSON.parse(storedState) as Partial<PlatformPersistedState>)
            : (storedState as Partial<PlatformPersistedState>);
        this.state = this.normalizeState(parsed);
      } else {
        // First boot only: import the existing JSON state if it is present.
        this.state = this.load();
        await platformDatabase.query(
          'INSERT INTO cryptoscanner_platform_state (state_key, schema_version, state) VALUES ($1, $2, $3::jsonb)',
          ['primary', this.state.schemaVersion, JSON.stringify(this.state)]
        );
      }

      const proSchemaResult = await ensureProDatabaseSchema(platformDatabase);
      if (!proSchemaResult.ok) {
        throw new Error(`PRO database schema initialization failed: ${proSchemaResult.error || 'unknown error'}`);
      }
      this.databaseEnabled = true;
      console.log('[platform-store] PostgreSQL database connected and initialized successfully.');
      this.ensureEnvAdminSeeded();
      await this.flushPersistence();
      await syncProStateToDatabase(platformDatabase, this.state);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      console.warn(
        `[platform-store] PostgreSQL unavailable (${msg}); using local JSON storage fallback.`
      );
      this.databaseEnabled = false;
      this.persistenceError = null;
      this.ensureEnvAdminSeeded();
    }
  }

  private persist(): void {
    const database = this.databaseEnabled ? platformDatabase : null;
    if (database) {
      const snapshot = JSON.stringify(this.state);
      const schemaVersion = this.state.schemaVersion;
      this.persistenceQueue = this.persistenceQueue
        .then(async () => {
          await database.query(
            'INSERT INTO cryptoscanner_platform_state (state_key, schema_version, state, updated_at) VALUES ($1, $2, $3::jsonb, NOW()) ON CONFLICT (state_key) DO UPDATE SET schema_version = EXCLUDED.schema_version, state = EXCLUDED.state, updated_at = NOW()',
            ['primary', schemaVersion, snapshot]
          );
          this.persistenceError = null;
        })
        .catch((error: unknown) => {
          this.persistenceError =
            error instanceof Error ? error : new Error(String(error));
          console.error(
            '[platform-store] PostgreSQL persistence failed:',
            this.persistenceError.message
          );
        });
      return;
    }

    try {
      const dir = path.dirname(this.filePath);
      if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
      const tmpPath = this.filePath + '.' + process.pid + '.tmp';
      fs.writeFileSync(tmpPath, JSON.stringify(this.state, null, 2), 'utf-8');
      fs.renameSync(tmpPath, this.filePath);
    } catch {
      // Keep local development usable on restricted filesystems.
    }
  }

  private async flushPersistence(): Promise<void> {
    if (!this.databaseEnabled) return;
    await this.persistenceQueue;
    if (this.persistenceError) throw this.persistenceError;
  }

  async flushWrites(): Promise<void> {
    await this.flushPersistence();
  }

  private ensureEnvAdminSeeded(): void {
    const strip = (s?: string | null): string => {
      if (!s) return '';
      let t = s.trim();
      if ((t.startsWith('"') && t.endsWith('"')) || (t.startsWith("'") && t.endsWith("'"))) {
        t = t.slice(1, -1).trim();
      }
      return t;
    };

    const envUser = strip(process.env.ADMIN_USERNAME || process.env.ADMIN_USER || process.env.ADMIN_NAME);
    const envEmail = strip(process.env.ADMIN_EMAIL || process.env.ADMIN_MAIL);
    const envPass = strip(process.env.ADMIN_PASSWORD || process.env.ADMIN_PASS || process.env.ADMIN_PWD);

    // Environment credentials bootstrap the first admin and keep that
    // environment-managed account synchronized across deployments.
    if (!envUser && !envEmail) {
      return;
    }
    if (!envPass || envPass.length < 6) {
      console.warn(
        '[platform-store] ADMIN_EMAIL/ADMIN_USERNAME is set, but ADMIN_PASSWORD is missing or shorter than 6 characters; skipping environment admin seed.'
      );
      return;
    }

    const resolvedEmail = (
      envEmail || `${envUser!.toLowerCase().replace(/[^a-z0-9._-]/g, '') || 'admin'}@local.admin`
    ).toLowerCase();
    const derivedUserBase = (envUser || resolvedEmail.split('@')[0] || 'admin')
      .toLowerCase()
      .replace(/[^a-z0-9._-]/g, '')
      .slice(0, 32);
    const resolvedUsername =
      derivedUserBase.length >= 3 ? derivedUserBase : `${derivedUserBase}admin`.slice(0, 32);

    // Find any existing admin:
    // 1. By previous env seeding flag
    // 2. By matching email
    // 3. By matching username
    // 4. Or the sole admin in the system
    const seededAdmin =
      this.state.users.find(
        (user) =>
          user.role === 'admin' &&
          (user.adminNotes === 'Seeded from environment variables' ||
            user.email.toLowerCase() === resolvedEmail ||
            (envUser && user.username.toLowerCase() === resolvedUsername))
      ) || this.state.users.find((user) => user.role === 'admin');

    if (seededAdmin) {
      const emailMatches = seededAdmin.email.toLowerCase() === resolvedEmail;
      const usernameMatches = !envUser || seededAdmin.username.toLowerCase() === resolvedUsername;
      const isActive = seededAdmin.status === 'active';

      if (emailMatches && usernameMatches && isActive) {
        if (seededAdmin.adminNotes !== 'Seeded from environment variables') {
          seededAdmin.adminNotes = 'Seeded from environment variables';
          this.persist();
        }
        return;
      }

      seededAdmin.email = resolvedEmail;
      if (envUser) seededAdmin.username = resolvedUsername;
      // Preserve existing administrator password hash across deployments/restarts.
      seededAdmin.status = 'active';
      seededAdmin.adminNotes = 'Seeded from environment variables';
      seededAdmin.updatedAt = Date.now();
      this.persist();
      console.log(
        `[platform-store] Administrator account metadata synchronized from environment variables (${seededAdmin.username} / ${seededAdmin.email}).`
      );
      return;
    }

    const now = Date.now();
    this.state.users.push({
      id: `usr-admin-${now}`,
      displayName: 'مدير المنصة',
      username: resolvedUsername,
      email: resolvedEmail,
      passwordHash: hashPassword(envPass),
      role: 'admin',
      status: 'active',
      groupId: null,
      startsAt: now,
      expiresAt: null,
      lastLoginAt: null,
      adminNotes: 'Seeded from environment variables',
      createdAt: now,
      updatedAt: now,
    });
    this.persist();
    console.log(
      `[platform-store] Initial administrator created from environment variables (${resolvedUsername} / ${resolvedEmail}).`
    );
  }

  sanitizeUser(u: StoredPlatformUser): PlatformUser {
    const { passwordHash: _ph, ...safe } = u;
    return structuredClone(safe);
  }

  hasAnyAdmin(): boolean {
    return this.state.users.some((u) => u.role === 'admin');
  }

  bootstrapFirstAdmin(input: {
    displayName: string;
    username: string;
    email: string;
    password: string;
  }): { ok: true; user: PlatformUser } | { ok: false; error: string } {
    if (this.hasAnyAdmin()) {
      return { ok: false, error: 'Admin account already initialized' };
    }
    const username = input.username.trim().toLowerCase();
    const email = input.email.trim().toLowerCase();
    if (!/^[a-z0-9._-]{3,32}$/.test(username)) {
      return { ok: false, error: 'Username must be 3-32 alphanumeric characters' };
    }
    if (!email.includes('@') || email.length < 5) {
      return { ok: false, error: 'Valid email is required' };
    }
    if (!input.password || input.password.length < 8) {
      return { ok: false, error: 'Password must be at least 8 characters' };
    }

    const now = Date.now();
    const admin: StoredPlatformUser = {
      id: `usr-admin-${crypto.randomUUID().slice(0, 8)}`,
      displayName: input.displayName.trim().slice(0, 64) || username,
      username,
      email,
      passwordHash: hashPassword(input.password),
      role: 'admin',
      status: 'active',
      groupId: null,
      startsAt: now,
      expiresAt: null,
      lastLoginAt: now,
      adminNotes: 'Initial administrator bootstrap',
      createdAt: now,
      updatedAt: now,
    };
    this.state.users.push(admin);
    this.addAuditLog({
      actorUserId: admin.id,
      actorUsername: admin.username,
      action: 'admin.bootstrap',
      targetType: 'user',
      targetId: admin.id,
      summary: `Initial admin account created (${admin.username})`,
      details: { role: 'admin' },
      ipHash: 'bootstrap',
    });
    this.persist();
    return { ok: true, user: this.sanitizeUser(admin) };
  }


  async bootstrapFirstAdminAtomic(input: {
    displayName: string; username: string; email: string; password: string;
  }): Promise<{ ok: true; user: PlatformUser } | { ok: false; error: string }> {
    const username = input.username.trim().toLowerCase();
    const email = input.email.trim().toLowerCase();
    if (!/^[a-z0-9._-]{3,32}$/.test(username)) return { ok: false, error: 'Username must be 3-32 alphanumeric characters' };
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return { ok: false, error: 'Valid email is required' };
    if (!input.password || input.password.length < 8) return { ok: false, error: 'Password must be at least 8 characters' };
    if (!platformDatabase || !this.databaseEnabled) return this.bootstrapFirstAdmin(input);

    const client = await platformDatabase.connect();
    try {
      await client.query('BEGIN');
      await client.query('SELECT pg_advisory_xact_lock($1)', [731904221]);
      const result = await client.query<{ state: unknown }>(
        'SELECT state FROM cryptoscanner_platform_state WHERE state_key = $1 FOR UPDATE', ['primary']
      );
      if (!result.rows[0]) throw new Error('Platform state row is missing; refusing administrator bootstrap');
      const raw = result.rows[0].state;
      const parsed = typeof raw === 'string' ? JSON.parse(raw) : raw;
      const nextState = this.normalizeState(parsed as Partial<PlatformPersistedState>);
      if (nextState.users.some((u) => u.role === 'admin')) {
        await client.query('ROLLBACK');
        this.state = nextState;
        return { ok: false, error: 'Administrator already initialized. Please sign in.' };
      }
      if (nextState.users.some((u) => u.username.toLowerCase() === username || u.email.toLowerCase() === email)) {
        await client.query('ROLLBACK');
        return { ok: false, error: 'Username or email already exists' };
      }
      const now = Date.now();
      const admin: StoredPlatformUser = {
        id: `usr-admin-${crypto.randomUUID().slice(0, 8)}`,
        displayName: input.displayName.trim().slice(0, 64) || username,
        username, email, passwordHash: hashPassword(input.password), role: 'admin',
        status: 'active', groupId: null, startsAt: now, expiresAt: null,
        lastLoginAt: now, adminNotes: 'Initial administrator bootstrap',
        createdAt: now, updatedAt: now,
      };
      nextState.users.push(admin);
      const audit: AuditLogEntry = {
        id: `audit-${crypto.randomUUID().slice(0, 12)}`,
        actorUserId: admin.id, actorUsername: admin.username, action: 'admin.bootstrap',
        targetType: 'user', targetId: admin.id,
        summary: `Initial admin account created (${admin.username})`,
        details: { role: 'admin' }, ipHash: 'bootstrap', createdAt: now,
      } as AuditLogEntry;
      nextState.auditLogs.unshift(audit);
      await client.query(
        'UPDATE cryptoscanner_platform_state SET schema_version = $2, state = $3::jsonb, updated_at = NOW() WHERE state_key = $1',
        ['primary', nextState.schemaVersion, JSON.stringify(nextState)]
      );
      await client.query('COMMIT');
      this.state = nextState;
      return { ok: true, user: this.sanitizeUser(admin) };
    } catch (error) {
      await client.query('ROLLBACK').catch(() => undefined);
      throw error;
    } finally {
      client.release();
    }
  }

  async createAdminPasswordReset(emailInput: string): Promise<{ userId: string; rawToken: string } | null> {
    if (!platformDatabase || !this.databaseEnabled) return null;
    const email = emailInput.trim().toLowerCase();
    const admin = this.state.users.find((u) => u.role === 'admin' && u.status === 'active' && u.email.toLowerCase() === email);
    if (!admin) return null;
    const rawToken = crypto.randomBytes(32).toString('base64url');
    const tokenHash = hashTokenSha256(rawToken);
    await platformDatabase.query('DELETE FROM cryptoscanner_password_reset_tokens WHERE expires_at <= NOW() OR used_at IS NOT NULL');
    await platformDatabase.query(
      'DELETE FROM cryptoscanner_password_reset_tokens WHERE user_id = $1 AND used_at IS NULL',
      [admin.id]
    );
    await platformDatabase.query(
      'INSERT INTO cryptoscanner_password_reset_tokens (token_hash, user_id, expires_at) VALUES ($1, $2, NOW() + INTERVAL \'20 minutes\')',
      [tokenHash, admin.id]
    );
    return { userId: admin.id, rawToken };
  }

  async completeAdminPasswordReset(rawToken: string, newPassword: string): Promise<boolean> {
    if (!platformDatabase || !this.databaseEnabled || rawToken.length < 32 || newPassword.length < 10) return false;
    const client = await platformDatabase.connect();
    try {
      await client.query('BEGIN');
      await client.query('SELECT pg_advisory_xact_lock($1)', [731904222]);
      const tokenHash = hashTokenSha256(rawToken);
      const tokenResult = await client.query<{ user_id: string }>(
        'SELECT user_id FROM cryptoscanner_password_reset_tokens WHERE token_hash = $1 AND used_at IS NULL AND expires_at > NOW() FOR UPDATE',
        [tokenHash]
      );
      const userId = tokenResult.rows[0]?.user_id;
      if (!userId) { await client.query('ROLLBACK'); return false; }
      const stateResult = await client.query<{ state: unknown }>(
        'SELECT state FROM cryptoscanner_platform_state WHERE state_key = $1 FOR UPDATE', ['primary']
      );
      if (!stateResult.rows[0]) { await client.query('ROLLBACK'); return false; }
      const rawState = stateResult.rows[0].state;
      const parsed = typeof rawState === 'string' ? JSON.parse(rawState) : rawState;
      const nextState = this.normalizeState(parsed as Partial<PlatformPersistedState>);
      const admin = nextState.users.find((u) => u.id === userId && u.role === 'admin' && u.status === 'active');
      if (!admin) { await client.query('ROLLBACK'); return false; }
      admin.passwordHash = hashPassword(newPassword);
      admin.updatedAt = Date.now();
      nextState.sessions = nextState.sessions.filter((s) => s.userId !== userId);
      await client.query(
        'UPDATE cryptoscanner_platform_state SET schema_version = $2, state = $3::jsonb, updated_at = NOW() WHERE state_key = $1',
        ['primary', nextState.schemaVersion, JSON.stringify(nextState)]
      );
      await client.query(
        'UPDATE cryptoscanner_password_reset_tokens SET used_at = NOW() WHERE user_id = $1 AND used_at IS NULL',
        [userId]
      );
      await client.query('COMMIT');
      this.state = nextState;
      return true;
    } catch (error) {
      await client.query('ROLLBACK').catch(() => undefined);
      throw error;
    } finally {
      client.release();
    }
  }

  authenticateUser(
    identifier: string,
    password: string
  ):
    | { ok: true; user: PlatformUser }
    | { ok: false; reason: 'invalid_credentials' | 'inactive' | 'expired'; status?: AccountStatus } {
    const norm = identifier.trim().toLowerCase();
    const user = this.state.users.find(
      (u) =>
        u.username.toLowerCase() === norm ||
        u.email.toLowerCase() === norm ||
        (norm === 'admin' && u.role === 'admin')
    );
    if (!user || !verifyPassword(password, user.passwordHash)) {
      return { ok: false, reason: 'invalid_credentials' };
    }

    const now = Date.now();
    if (user.expiresAt && now > user.expiresAt && user.status !== 'expired') {
      user.status = 'expired';
      user.updatedAt = now;
      this.revokeUserSessions(user.id);
    }

    if (user.status === 'expired') {
      return { ok: false, reason: 'expired', status: 'expired' };
    }
    if (user.status !== 'active') {
      return { ok: false, reason: 'inactive', status: user.status };
    }
    if (user.startsAt && now < user.startsAt) {
      return { ok: false, reason: 'inactive', status: 'pending' };
    }

    user.lastLoginAt = now;
    user.updatedAt = now;
    this.persist();
    return { ok: true, user: this.sanitizeUser(user) };
  }

  createSession(
    userId: string,
    role: PlatformRole,
    ttlMs = 7 * 24 * 3_600_000
  ): { rawToken: string; session: SessionRecord } {
    const now = Date.now();
    this.state.sessions = this.state.sessions.filter((s) => s.expiresAt > now);
    const rawToken = crypto.randomBytes(32).toString('hex');
    const session: SessionRecord = {
      id: `ses-${crypto.randomUUID().slice(0, 12)}`,
      userId,
      sessionHash: hashTokenSha256(rawToken),
      role,
      expiresAt: now + ttlMs,
      createdAt: now,
    };
    this.state.sessions.push(session);
    this.persist();
    return { rawToken, session };
  }

  getActiveSessionAndUser(
    rawToken: string | undefined
  ): { session: SessionRecord; user: PlatformUser } | null {
    if (!rawToken || rawToken.length < 32) return null;
    const now = Date.now();
    const tokenHash = hashTokenSha256(rawToken);
    const session = this.state.sessions.find((s) => {
      if (s.expiresAt <= now) return false;
      const a = Buffer.from(s.sessionHash, 'hex');
      const b = Buffer.from(tokenHash, 'hex');
      return a.length === b.length && crypto.timingSafeEqual(a, b);
    });
    if (!session) return null;

    if (session.role === 'demo' && session.userId === 'usr-demo-guest') {
      if (!this.state.demoConfig.enabled) return null;
      return {
        session,
        user: {
          id: 'usr-demo-guest',
          displayName: this.state.demoConfig.demoDisplayName || 'Demo Member',
          username: this.state.demoConfig.demoUsername || 'demo',
          email: 'demo@local',
          role: 'demo',
          status: 'active',
          groupId: 'grp-trial',
          startsAt: null,
          expiresAt: null,
          lastLoginAt: now,
          adminNotes: '',
          createdAt: now,
          updatedAt: now,
        },
      };
    }

    const user = this.state.users.find((u) => u.id === session.userId);
    if (!user) return null;

    if (user.expiresAt && now > user.expiresAt) {
      user.status = 'expired';
      user.updatedAt = now;
      this.revokeUserSessions(user.id);
      return null;
    }

    if (user.status !== 'active') return null;

    return { session, user: this.sanitizeUser(user) };
  }

  deleteSessionByToken(rawToken: string | undefined): void {
    if (!rawToken) return;
    const tokenHash = hashTokenSha256(rawToken);
    const prevLen = this.state.sessions.length;
    this.state.sessions = this.state.sessions.filter((s) => s.sessionHash !== tokenHash);
    if (this.state.sessions.length !== prevLen) {
      this.persist();
    }
  }

  revokeUserSessions(userId: string): number {
    const before = this.state.sessions.length;
    this.state.sessions = this.state.sessions.filter((s) => s.userId !== userId);
    const removed = before - this.state.sessions.length;
    if (removed > 0) this.persist();
    return removed;
  }

  // ---- Users & Groups ----
  listUsers(): PlatformUser[] {
    const now = Date.now();
    let changed = false;
    for (const u of this.state.users) {
      if (u.expiresAt && now > u.expiresAt && u.status === 'active') {
        u.status = 'expired';
        u.updatedAt = now;
        changed = true;
      }
    }
    if (changed) this.persist();
    return this.state.users.map((u) => this.sanitizeUser(u));
  }

  getUserById(id: string): PlatformUser | null {
    const u = this.state.users.find((x) => x.id === id);
    return u ? this.sanitizeUser(u) : null;
  }

  createUser(
    input: {
      displayName: string;
      username: string;
      email: string;
      password: string;
      role?: PlatformRole;
      status?: AccountStatus;
      groupId?: string | null;
      startsAt?: number | null;
      expiresAt?: number | null;
      adminNotes?: string;
    },
    actor: { id: string; username: string; ipHash: string }
  ): { ok: true; user: PlatformUser } | { ok: false; error: string } {
    const username = String(input.username || '').trim().toLowerCase();
    const email = String(input.email || '').trim().toLowerCase();
    if (!/^[a-z0-9._-]{3,32}$/.test(username)) {
      return { ok: false, error: 'Username must be 3-32 chars (a-z, 0-9, ., _, -)' };
    }
    if (!email.includes('@') || email.length < 5) {
      return { ok: false, error: 'Valid email is required' };
    }
    if (!input.password || input.password.length < 8) {
      return { ok: false, error: 'Password must be at least 8 characters' };
    }
    if (
      this.state.users.some(
        (u) => u.username.toLowerCase() === username || u.email.toLowerCase() === email
      )
    ) {
      return { ok: false, error: 'Username or email already exists' };
    }

    const role: PlatformRole =
      input.role === 'admin' || input.role === 'demo' ? input.role : 'member';
    const status: AccountStatus =
      input.status === 'pending' || input.status === 'suspended' || input.status === 'expired'
        ? input.status
        : 'active';
    const now = Date.now();
    const record: StoredPlatformUser = {
      id: `usr-${crypto.randomUUID().slice(0, 8)}`,
      displayName: String(input.displayName || username).trim().slice(0, 64),
      username,
      email,
      passwordHash: hashPassword(input.password),
      role,
      status,
      groupId:
        role === 'admin'
          ? null
          : input.groupId && this.state.memberGroups.some((g) => g.id === input.groupId)
            ? input.groupId
            : 'grp-standard',
      startsAt: typeof input.startsAt === 'number' ? input.startsAt : now,
      expiresAt: typeof input.expiresAt === 'number' ? input.expiresAt : null,
      lastLoginAt: null,
      adminNotes: String(input.adminNotes || '').slice(0, 500),
      createdAt: now,
      updatedAt: now,
    };

    this.state.users.unshift(record);
    this.addAuditLog({
      actorUserId: actor.id,
      actorUsername: actor.username,
      action: 'user.create',
      targetType: 'user',
      targetId: record.id,
      summary: `Created ${record.role} account ${record.username} (${record.status})`,
      details: { username: record.username, role: record.role, status: record.status, groupId: record.groupId },
      ipHash: actor.ipHash,
    });
    this.persist();
    return { ok: true, user: this.sanitizeUser(record) };
  }

  updateUser(
    id: string,
    patch: {
      displayName?: string;
      email?: string;
      role?: PlatformRole;
      status?: AccountStatus;
      groupId?: string | null;
      startsAt?: number | null;
      expiresAt?: number | null;
      adminNotes?: string;
    },
    actor: { id: string; username: string; ipHash: string }
  ): { ok: true; user: PlatformUser } | { ok: false; error: string } {
    const user = this.state.users.find((u) => u.id === id);
    if (!user) return { ok: false, error: 'User not found' };

    if (
      user.id === actor.id &&
      ((patch.role && patch.role !== 'admin') ||
        (patch.status && patch.status !== 'active'))
    ) {
      return { ok: false, error: 'Cannot downgrade or suspend your own active admin account' };
    }

    if (patch.email !== undefined) {
      const em = String(patch.email).trim().toLowerCase();
      if (!em.includes('@') || em.length < 5) return { ok: false, error: 'Invalid email' };
      if (this.state.users.some((u) => u.id !== id && u.email.toLowerCase() === em)) {
        return { ok: false, error: 'Email already used by another user' };
      }
      user.email = em;
    }

    if (patch.displayName !== undefined) {
      user.displayName = String(patch.displayName).trim().slice(0, 64) || user.username;
    }
    if (patch.role === 'admin' || patch.role === 'member' || patch.role === 'demo') {
      user.role = patch.role;
    }
    if (
      patch.status === 'pending' ||
      patch.status === 'active' ||
      patch.status === 'suspended' ||
      patch.status === 'expired'
    ) {
      user.status = patch.status;
      if (patch.status !== 'active') {
        this.revokeUserSessions(user.id);
      }
    }
    if (patch.groupId !== undefined) {
      user.groupId =
        patch.groupId && this.state.memberGroups.some((g) => g.id === patch.groupId)
          ? patch.groupId
          : null;
    }
    if (patch.startsAt !== undefined) user.startsAt = patch.startsAt;
    if (patch.expiresAt !== undefined) user.expiresAt = patch.expiresAt;
    if (patch.adminNotes !== undefined) {
      user.adminNotes = String(patch.adminNotes).slice(0, 500);
    }
    user.updatedAt = Date.now();

    this.addAuditLog({
      actorUserId: actor.id,
      actorUsername: actor.username,
      action: 'user.update',
      targetType: 'user',
      targetId: user.id,
      summary: `Updated user ${user.username}`,
      details: scrubAuditDetails(patch as Record<string, unknown>),
      ipHash: actor.ipHash,
    });
    this.persist();
    return { ok: true, user: this.sanitizeUser(user) };
  }

  resetUserPassword(
    id: string,
    newPassword: string,
    actor: { id: string; username: string; ipHash: string }
  ): { ok: true } | { ok: false; error: string } {
    const user = this.state.users.find((u) => u.id === id);
    if (!user) return { ok: false, error: 'User not found' };
    if (!newPassword || newPassword.length < 8) {
      return { ok: false, error: 'New password must be at least 8 characters' };
    }
    user.passwordHash = hashPassword(newPassword);
    user.updatedAt = Date.now();
    this.revokeUserSessions(user.id);
    this.addAuditLog({
      actorUserId: actor.id,
      actorUsername: actor.username,
      action: 'user.reset_password',
      targetType: 'user',
      targetId: user.id,
      summary: `Reset password & revoked sessions for ${user.username}`,
      details: { username: user.username },
      ipHash: actor.ipHash,
    });
    this.persist();
    return { ok: true };
  }

  deleteUser(
    id: string,
    actor: { id: string; username: string; ipHash: string }
  ): { ok: true } | { ok: false; error: string } {
    if (id === actor.id) {
      return { ok: false, error: 'Cannot delete your own active admin account' };
    }
    const idx = this.state.users.findIndex((u) => u.id === id);
    if (idx < 0) return { ok: false, error: 'User not found' };
    const [removed] = this.state.users.splice(idx, 1);
    this.revokeUserSessions(id);
    this.addAuditLog({
      actorUserId: actor.id,
      actorUsername: actor.username,
      action: 'user.delete',
      targetType: 'user',
      targetId: id,
      summary: `Deleted user account ${removed.username}`,
      details: { username: removed.username, role: removed.role },
      ipHash: actor.ipHash,
    });
    this.persist();
    return { ok: true };
  }

  listGroups(): MemberGroup[] {
    return structuredClone(this.state.memberGroups);
  }

  upsertGroup(
    input: {
      id?: string;
      name: string;
      description?: string;
      settings?: Partial<MemberGroup['settings']>;
    },
    actor: { id: string; username: string; ipHash: string }
  ): MemberGroup {
    const now = Date.now();
    const existing = input.id
      ? this.state.memberGroups.find((g) => g.id === input.id)
      : undefined;
    if (existing) {
      existing.name = String(input.name || existing.name).trim().slice(0, 48);
      if (input.description !== undefined) {
        existing.description = String(input.description).slice(0, 200);
      }
      if (input.settings) {
        existing.settings = {
          ...existing.settings,
          ...input.settings,
        };
      }
      existing.updatedAt = now;
      this.addAuditLog({
        actorUserId: actor.id,
        actorUsername: actor.username,
        action: 'group.update',
        targetType: 'member_group',
        targetId: existing.id,
        summary: `Updated group ${existing.name}`,
        details: { name: existing.name },
        ipHash: actor.ipHash,
      });
      this.persist();
      return structuredClone(existing);
    }

    const created: MemberGroup = {
      id: `grp-${crypto.randomUUID().slice(0, 8)}`,
      name: String(input.name || 'Custom Group').trim().slice(0, 48),
      description: String(input.description || '').slice(0, 200),
      settings: {
        badgeColor: input.settings?.badgeColor || '#3B82F6',
        maxSignalsVisible: Number(input.settings?.maxSignalsVisible) || 50,
        allowedTimeframes: Array.isArray(input.settings?.allowedTimeframes)
          ? input.settings!.allowedTimeframes
          : ['5m', '15m', '1h', '4h', '1d'],
      },
      createdAt: now,
      updatedAt: now,
    };
    this.state.memberGroups.push(created);
    this.addAuditLog({
      actorUserId: actor.id,
      actorUsername: actor.username,
      action: 'group.create',
      targetType: 'member_group',
      targetId: created.id,
      summary: `Created group ${created.name}`,
      details: { name: created.name },
      ipHash: actor.ipHash,
    });
    this.persist();
    return structuredClone(created);
  }

  // ---- Markets ----
  listMarkets(): PlatformMarket[] {
    return [...this.state.markets]
      .sort((a, b) => a.displayOrder - b.displayOrder || a.symbol.localeCompare(b.symbol))
      .map((m) => structuredClone(m));
  }

  upsertMarket(
    input: Partial<PlatformMarket> & { symbol: string },
    actor: { id: string; username: string; ipHash: string }
  ): PlatformMarket {
    const now = Date.now();
    const symbol = input.symbol.trim().toUpperCase();
    const existing = this.state.markets.find((m) => m.symbol === symbol);
    if (existing) {
      if (typeof input.isEnabled === 'boolean') existing.isEnabled = input.isEnabled;
      if (typeof input.isVisibleToMembers === 'boolean') {
        existing.isVisibleToMembers = input.isVisibleToMembers;
      }
      if (typeof input.displayOrder === 'number' && Number.isFinite(input.displayOrder)) {
        existing.displayOrder = input.displayOrder;
      }
      if (Array.isArray(input.allowedTimeframes)) {
        existing.allowedTimeframes = input.allowedTimeframes;
      }
      if (Array.isArray(input.categoryTags)) {
        existing.categoryTags = input.categoryTags.map((t) => String(t).slice(0, 24));
      }
      if (Array.isArray(input.groupIds)) {
        existing.groupIds = input.groupIds;
      }
      if (input.internalNotes !== undefined) {
        existing.internalNotes = String(input.internalNotes).slice(0, 400);
      }
      if (input.binanceStatus) existing.binanceStatus = input.binanceStatus;
      existing.updatedAt = now;
      this.addAuditLog({
        actorUserId: actor.id,
        actorUsername: actor.username,
        action: 'market.update',
        targetType: 'market',
        targetId: existing.id,
        summary: `Updated market ${symbol} (visible=${existing.isVisibleToMembers}, enabled=${existing.isEnabled})`,
        details: { symbol, isVisibleToMembers: existing.isVisibleToMembers, isEnabled: existing.isEnabled },
        ipHash: actor.ipHash,
      });
      this.persist();
      return structuredClone(existing);
    }

    const baseAsset = symbol.replace(/USDT$/, '');
    const created: PlatformMarket = {
      id: `mkt-${symbol}`,
      symbol,
      baseAsset,
      quoteAsset: 'USDT',
      binanceStatus: input.binanceStatus || 'TRADING',
      isEnabled: input.isEnabled !== false,
      isVisibleToMembers: input.isVisibleToMembers !== false,
      displayOrder:
        typeof input.displayOrder === 'number'
          ? input.displayOrder
          : this.state.markets.length + 1,
      allowedTimeframes: Array.isArray(input.allowedTimeframes)
        ? input.allowedTimeframes
        : ['5m', '15m', '1h', '4h', '1d'],
      categoryTags: Array.isArray(input.categoryTags) ? input.categoryTags : [],
      internalNotes: String(input.internalNotes || '').slice(0, 400),
      groupIds:
        Array.isArray(input.groupIds) && input.groupIds.length > 0
          ? input.groupIds
          : this.state.memberGroups.map((g) => g.id),
      lastPrice: null,
      priceChangePercent: null,
      quoteVolume: null,
      lastUpdatedAt: null,
      sourceStatus: 'manual',
      createdAt: now,
      updatedAt: now,
    };
    this.state.markets.push(created);
    this.addAuditLog({
      actorUserId: actor.id,
      actorUsername: actor.username,
      action: 'market.create',
      targetType: 'market',
      targetId: created.id,
      summary: `Added market ${symbol}`,
      details: { symbol },
      ipHash: actor.ipHash,
    });
    this.persist();
    return structuredClone(created);
  }

  updateMarketById(
    id: string,
    patch: Partial<PlatformMarket>,
    actor: { id: string; username: string; ipHash: string }
  ): PlatformMarket | null {
    const target = this.state.markets.find((m) => m.id === id || m.symbol === id.toUpperCase());
    if (!target) return null;
    return this.upsertMarket({ ...patch, symbol: target.symbol }, actor);
  }

  syncMarketsFromScanner(results: UnifiedScanResult[]): void {
    const now = Date.now();
    let changed = false;
    for (const r of results) {
      const existing = this.state.markets.find((m) => m.symbol === r.symbol);
      if (existing) {
        existing.lastPrice = r.price;
        existing.priceChangePercent = r.priceChangePercent;
        existing.quoteVolume = r.quoteVolume;
        existing.lastUpdatedAt = r.updatedAt || now;
        existing.binanceStatus = 'TRADING';
        existing.sourceStatus = 'live';
        existing.updatedAt = now;
        changed = true;
      } else if (this.state.markets.length < 400) {
        this.state.markets.push({
          id: `mkt-${r.symbol}`,
          symbol: r.symbol,
          baseAsset: r.baseAsset,
          quoteAsset: 'USDT',
          binanceStatus: 'TRADING',
          isEnabled: true,
          isVisibleToMembers: true,
          displayOrder: this.state.markets.length + 1,
          allowedTimeframes: ['5m', '15m', '1h', '4h', '1d'],
          categoryTags: [],
          internalNotes: '',
          groupIds: this.state.memberGroups.map((g) => g.id),
          lastPrice: r.price,
          priceChangePercent: r.priceChangePercent,
          quoteVolume: r.quoteVolume,
          lastUpdatedAt: r.updatedAt || now,
          sourceStatus: 'live',
          createdAt: now,
          updatedAt: now,
        });
        changed = true;
      }
    }
    if (changed) this.persist();
  }

  listMemberMarkets(user: PlatformUser): MemberMarketDTO[] {
    const isAdminOrNoGroup = user.role === 'admin' || !user.groupId;
    return this.listMarkets()
      .filter((m) => {
        if (!m.isEnabled || !m.isVisibleToMembers) return false;
        if (!isAdminOrNoGroup && m.groupIds.length > 0 && !m.groupIds.includes(user.groupId!)) {
          return false;
        }
        return true;
      })
      .map((m) => ({
        id: m.id,
        symbol: m.symbol,
        baseAsset: m.baseAsset,
        quoteAsset: m.quoteAsset,
        displayOrder: m.displayOrder,
        allowedTimeframes: m.allowedTimeframes,
        categoryTags: m.categoryTags,
        lastPrice: m.lastPrice,
        priceChangePercent: m.priceChangePercent,
        quoteVolume: m.quoteVolume,
        lastUpdatedAt: m.lastUpdatedAt,
      }));
  }

  // ---- Signals & Lifecycle ----
  private recordSignalEvent(event: Omit<SignalEventRecord, 'id' | 'createdAt'>): void {
    this.state.signalEvents.unshift({
      ...event,
      id: `sevt-${crypto.randomUUID().slice(0, 10)}`,
      createdAt: Date.now(),
    });
    if (this.state.signalEvents.length > 4000) {
      this.state.signalEvents.length = 4000;
    }
  }

  listSignals(opts?: { isDemo?: boolean; status?: string }): PlatformSignal[] {
    return this.state.signals
      .filter((s) => {
        if (opts?.isDemo !== undefined && s.isDemo !== opts.isDemo) return false;
        if (opts?.status && s.status !== opts.status) return false;
        return true;
      })
      .sort((a, b) => b.detectedAt - a.detectedAt)
      .map((s) => structuredClone(s));
  }

  getSignalById(id: string): {
    signal: PlatformSignal;
    events: SignalEventRecord[];
    outcome: SignalOutcomeRecord | null;
  } | null {
    const signal = this.state.signals.find((s) => s.id === id);
    if (!signal) return null;
    const events = this.state.signalEvents
      .filter((e) => e.signalId === id)
      .sort((a, b) => b.createdAt - a.createdAt);
    const outcome = this.state.signalOutcomes.find((o) => o.signalId === id) || null;
    return {
      signal: structuredClone(signal),
      events: structuredClone(events),
      outcome: outcome ? structuredClone(outcome) : null,
    };
  }

  transitionSignalStatus(
    id: string,
    newStatus: SignalLifecycleStatus,
    actor: { id: string; username: string; ipHash: string },
    meta?: {
      customTitle?: string;
      adminNote?: string;
      visibleGroupIds?: string[];
      showFullDetails?: boolean;
      eventType?: SignalEventRecord['eventType'];
    }
  ): { ok: true; signal: PlatformSignal } | { ok: false; error: string } {
    const sig = this.state.signals.find((s) => s.id === id);
    if (!sig) return { ok: false, error: 'Signal not found' };
    if (sig.isDemo) {
      return { ok: false, error: 'Demo signals cannot be promoted or altered as real signals' };
    }

    const prevStatus = sig.status;
    if (
      prevStatus !== newStatus &&
      !ALLOWED_LIFECYCLE_TRANSITIONS[prevStatus]?.includes(newStatus)
    ) {
      return {
        ok: false,
        error: `Invalid lifecycle transition from ${prevStatus} to ${newStatus}`,
      };
    }

    const now = Date.now();
    sig.status = newStatus;
    if ((newStatus === 'published' || newStatus === 'active') && !sig.publishedAt) {
      sig.publishedAt = now;
    }
    if (meta?.customTitle !== undefined) {
      sig.visibility.customTitle = String(meta.customTitle).slice(0, 100);
    }
    if (meta?.adminNote !== undefined) {
      sig.visibility.adminNote = String(meta.adminNote).slice(0, 300);
    }
    if (Array.isArray(meta?.visibleGroupIds)) {
      sig.visibility.visibleGroupIds = meta.visibleGroupIds;
    }
    if (typeof meta?.showFullDetails === 'boolean') {
      sig.visibility.showFullDetails = meta.showFullDetails;
    }
    sig.updatedAt = now;

    this.recordSignalEvent({
      signalId: sig.id,
      eventType:
        meta?.eventType ||
        (newStatus === 'published'
          ? 'published'
          : newStatus === 'archived'
            ? 'archived'
            : 'status_changed'),
      previousStatus: prevStatus,
      newStatus,
      eventData: {
        customTitle: sig.visibility.customTitle,
        visibleGroupIds: sig.visibility.visibleGroupIds,
      },
      actorUserId: actor.id,
    });

    this.addAuditLog({
      actorUserId: actor.id,
      actorUsername: actor.username,
      action: `signal.${newStatus}`,
      targetType: 'signal',
      targetId: sig.id,
      summary: `${sig.symbol} signal ${prevStatus} -> ${newStatus}`,
      details: { symbol: sig.symbol, strategyId: sig.strategyId, prevStatus, newStatus },
      ipHash: actor.ipHash,
    });

    this.persist();
    return { ok: true, signal: structuredClone(sig) };
  }

  recordTelegramDeliveredSignal(
    payload: TelegramAlertPayload,
    delivery: { deliveredAt: number; deliveredCount: number }
  ): PlatformSignal {
    const now = delivery.deliveredAt;
    const dedupKey =
      payload.dedupKey?.trim() ||
      `${payload.symbol}:${payload.strategy}:${payload.timeframe}`;
    const existing = this.state.signals.find(
      (signal) =>
        !signal.isDemo &&
        signal.source === 'telegram' &&
        signal.dedupKey === dedupKey &&
        !['expired', 'invalidated', 'archived'].includes(signal.status)
    );

    const snapshot: SignalSnapshot = {
      schemaVersion: 1,
      rsi: payload.rsi,
      bbWidthPercentile: payload.bbWidthPercentile,
      volumeRatio20: payload.volumeRatio,
      takerBuyPct: payload.takerBuyPct,
      entryPrice: payload.entryPrice,
      stopLoss: payload.stopLoss,
      tp1: payload.tp1,
      tp2: payload.tp2,
      tp3: payload.tp3,
      riskRewardRatio: payload.riskRewardRatio,
      reliabilityScore: payload.reliabilityScore ?? payload.score,
      riskLevel: undefined,
      reasonsAr: payload.reasonAr ? [payload.reasonAr] : [],
      reasonsEn: payload.reason ? [payload.reason] : [],
      warningsAr: payload.riskFactorsAr ? [payload.riskFactorsAr] : [],
      warningsEn: payload.riskFactors ? [payload.riskFactors] : [],
      binanceUrl: payload.binanceUrl,
      priceChangePercent: payload.priceChangePercent,
      sparkline: payload.candles?.slice(-80).map((candle) => candle.c),
      quoteVolume: undefined,
      telegramAlertType: payload.alertType,
      telegramAlertTypeAr: payload.alertTypeAr || payload.alertType,
      telegramStatus: payload.status,
      telegramStatusAr: payload.statusAr || payload.status,
      indicatorsSummary: payload.indicatorsSummary,
      reason: payload.reason,
      reasonAr: payload.reasonAr,
      riskFactors: payload.riskFactors,
      riskFactorsAr: payload.riskFactorsAr,
      reliabilityLabel: payload.reliabilityLabel,
      strategySummary: payload.strategySummary,
      entryProximity: payload.entryProximity,
      tradesSurgeRatio: payload.tradesSurgeRatio,
      spreadPct: payload.spreadPct,
      alignedStrategiesCount: payload.alignedStrategiesCount,
      totalStrategies: payload.totalStrategies,
      closedCandlePrice: payload.closedCandlePrice,
      ladderLabelAr: payload.ladderLabelAr,
      ladderLabelEn: payload.ladderLabelEn,
      telegramDeliveryConfirmed: true,
      telegramDeliveredAt: now,
      candles: payload.candles?.slice(-80),
      strategyVotes: payload.strategyVotes?.map((vote) => ({ ...vote })),
    };

    if (existing) {
      const previousStatus = existing.status;
      existing.currentPrice = payload.price;
      existing.score = payload.score;
      existing.snapshot = snapshot;
      existing.updatedAt = now;
      if (existing.status === 'weakened') existing.status = 'published';
      this.recordSignalEvent({
        signalId: existing.id,
        eventType: 'edited',
        previousStatus,
        newStatus: existing.status,
        eventData: {
          source: 'telegram',
          deliveryConfirmed: true,
          deliveredAt: now,
          deliveredCount: delivery.deliveredCount,
          alertType: payload.alertType,
          score: payload.score,
        },
        actorUserId: null,
      });
      this.persist();
      return structuredClone(existing);
    }

    const id = `tg-${payload.symbol.toLowerCase()}-${payload.strategy}-${now}`;
    const signal: PlatformSignal = {
      id,
      dedupKey,
      symbol: payload.symbol,
      baseAsset: payload.symbol.replace(/USDT$/, ''),
      strategyId: payload.strategy,
      timeframe: payload.timeframe,
      detectedAt: now,
      publishedAt: now,
      entryPrice: payload.entryPrice ?? payload.price,
      currentPrice: payload.price,
      score: payload.score,
      status: 'published',
      source: 'telegram',
      snapshot,
      isDemo: false,
      visibility: {
        visibleGroupIds: [],
        showFullDetails: true,
      },
      createdAt: now,
      updatedAt: now,
    };

    this.state.signals.unshift(signal);
    this.recordSignalEvent({
      signalId: id,
      eventType: 'published',
      previousStatus: null,
      newStatus: 'published',
      eventData: {
        source: 'telegram',
        deliveryConfirmed: true,
        deliveredAt: now,
        deliveredCount: delivery.deliveredCount,
        alertType: payload.alertType,
        score: payload.score,
      },
      actorUserId: null,
    });

    this.state.signalOutcomes.unshift({
      id: `out-${id}`,
      signalId: id,
      symbol: signal.symbol,
      strategyId: signal.strategyId,
      timeframe: signal.timeframe,
      isDemo: false,
      evaluationStatus:
        signal.entryPrice && payload.stopLoss && payload.tp1 ? 'evaluating' : 'pending',
      evaluatedAt: null,
      referencePrice: signal.entryPrice,
      stopLossPrice: payload.stopLoss ?? null,
      tp1Price: payload.tp1 ?? null,
      tp2Price: payload.tp2 ?? null,
      tp3Price: payload.tp3 ?? null,
      maxFavorableMovePct: 0,
      maxAdverseMovePct: 0,
      finalReturnPct: 0,
      success: null,
      milestoneHit: null,
      durationSeconds: 0,
      marketRegime: 'unknown',
      feePctIncluded: this.state.platformSettings.successDefinition.defaultFeePct,
      slippagePctIncluded: this.state.platformSettings.successDefinition.defaultSlippagePct,
      metrics: {
        initialScore: payload.score,
        reliabilityScore: payload.reliabilityScore ?? payload.score,
        telegramDeliveryConfirmed: true,
      },
      createdAt: now,
      updatedAt: now,
    });

    this.persist();
    return structuredClone(signal);
  }

  ingestScannerResults(results: UnifiedScanResult[], defaultTf: Timeframe = '1h'): void {
    const now = Date.now();
    const settings = this.state.platformSettings;
    const dedupMs = Math.max(5, settings.dedupWindowMinutes) * 60_000;
    const marketMap = new Map(this.state.markets.map((m) => [m.symbol, m]));

    // Update live price on non-demo active/published signals first
    const priceBySym = new Map<string, number>();
    for (const r of results) {
      priceBySym.set(r.symbol, r.price);
    }
    for (const sig of this.state.signals) {
      if (sig.isDemo) continue;
      const liveP = priceBySym.get(sig.symbol);
      if (liveP && liveP > 0) {
        sig.currentPrice = liveP;
        sig.updatedAt = now;
      }
    }

    let createdAny = false;
    for (const r of results) {
      // Skip weak or failed or high-risk chasing alerts from being ingested as clean signals
      const rel = r.reliabilityScore ?? r.totalScore;
      if (
        rel < 65 ||
        r.riskLevel === 'high' ||
        r.ignition.stage === 'late_chasing' ||
        r.earlyDetection.classification === 'Failed Breakout'
      ) {
        continue;
      }

      const market = marketMap.get(r.symbol);
      if (market && !market.isEnabled) continue;

      const strategyId =
        r.preExplosion &&
        (r.preExplosion.lifecycle.stage === 'Pre-Breakout' ||
          r.preExplosion.lifecycle.stage === 'Building Momentum') &&
        r.preExplosion.preExplosionScore >= 68
          ? 'preBreakout'
          : r.ignition.stage === 'ignition_entry'
            ? 'scalpingExplosion'
            : r.breakout.score >= 70
              ? 'breakout'
              : 'earlyDetection';

      const tf =
        strategyId === 'scalpingExplosion'
          ? r.scalpingExplosion?.timeframe || defaultTf
          : r.earlyDetection.timeframe || defaultTf;

      const dedupKey = `${r.symbol}:${strategyId}:${tf}`;
      const recentExisting = this.state.signals.find(
        (s) =>
          !s.isDemo &&
          s.dedupKey === dedupKey &&
          s.status !== 'archived' &&
          s.status !== 'expired' &&
          s.status !== 'invalidated' &&
          now - s.detectedAt < dedupMs
      );

      if (recentExisting) {
        recentExisting.currentPrice = r.price;
        recentExisting.score = Math.max(recentExisting.score, r.totalScore);
        recentExisting.updatedAt = now;
        continue;
      }

      const initialStatus: SignalLifecycleStatus = 'published';

      const refs = r.referenceLevels;
      const snapshot: SignalSnapshot = {
        schemaVersion: 1,
        rsi: Number.isFinite(r.primaryIndicators?.rsi)
          ? Number(r.primaryIndicators.rsi.toFixed(1))
          : undefined,
        macdHistogram: Number.isFinite(r.primaryIndicators?.macd?.histogram)
          ? Number(r.primaryIndicators.macd.histogram.toFixed(6))
          : undefined,
        macdLine: Number.isFinite(r.primaryIndicators?.macd?.line)
          ? Number(r.primaryIndicators.macd.line.toFixed(6))
          : undefined,
        volumeRatio20: Number.isFinite(r.primaryIndicators?.volumeRatio20)
          ? Number(r.primaryIndicators.volumeRatio20.toFixed(2))
          : undefined,
        takerBuyPct: Number.isFinite(r.ignition?.takerBuyPct)
          ? Number(r.ignition.takerBuyPct.toFixed(1))
          : undefined,
        bbWidthPercentile: Number.isFinite(r.primaryIndicators?.bollinger?.widthPercentile)
          ? Math.round(r.primaryIndicators.bollinger.widthPercentile)
          : undefined,
        entryPrice: refs?.entryPrice > 0 ? refs.entryPrice : undefined,
        stopLoss: refs?.stopLoss > 0 ? refs.stopLoss : undefined,
        tp1: refs?.tp1 > 0 ? refs.tp1 : undefined,
        tp2: refs?.tp2 > 0 ? refs.tp2 : undefined,
        tp3: refs?.tp3 > 0 ? refs.tp3 : undefined,
        riskRewardRatio: refs?.riskRewardRatio > 0 ? refs.riskRewardRatio : undefined,
        riskLevel: r.riskLevel,
        reliabilityScore: rel,
        preExplosionScore: r.preExplosion?.preExplosionScore,
        preExplosionStage: r.preExplosion?.lifecycle.stage,
        marketRegime:
          r.primaryIndicators.ema9 > r.primaryIndicators.ema21 &&
          r.primaryIndicators.ema21 > r.primaryIndicators.ema50
            ? 'uptrend'
            : r.primaryIndicators.ema9 < r.primaryIndicators.ema21 &&
                r.primaryIndicators.ema21 < r.primaryIndicators.ema50
              ? 'downtrend'
              : 'sideways',
        reasonsAr: r.appearanceReasonsAr?.slice(0, 4) || [],
        reasonsEn: r.appearanceReasonsEn?.slice(0, 4) || [],
        warningsAr: r.negativeFactorsAr?.slice(0, 3) || [],
        warningsEn: r.negativeFactorsEn?.slice(0, 3) || [],
        binanceUrl: r.binanceUrl,
        quoteVolume: r.quoteVolume,
        priceChangePercent: Number(r.priceChangePercent.toFixed(2)),
        sparkline: Array.isArray(r.sparkline) ? r.sparkline.slice(-24) : undefined,
      };

      const sigId = `sig-${r.symbol.toLowerCase()}-${strategyId}-${now}-${Math.floor(Math.random() * 1000)}`;
      const signal: PlatformSignal = {
        id: sigId,
        dedupKey,
        symbol: r.symbol,
        baseAsset: r.baseAsset,
        strategyId,
        timeframe: tf,
        detectedAt: now,
        publishedAt: initialStatus === 'published' ? now : null,
        entryPrice: refs?.entryPrice > 0 ? refs.entryPrice : r.price,
        currentPrice: r.price,
        score: r.totalScore,
        status: initialStatus,
        source: 'scanner',
        snapshot,
        isDemo: false,
        visibility: {
          visibleGroupIds: [],
          showFullDetails: true,
        },
        createdAt: now,
        updatedAt: now,
      };

      this.state.signals.unshift(signal);
      this.recordSignalEvent({
        signalId: sigId,
        eventType: initialStatus === 'published' ? 'published' : 'detected',
        previousStatus: null,
        newStatus: initialStatus,
        eventData: { score: signal.score, reliabilityScore: rel, strategyId },
        actorUserId: null,
      });

      this.state.signalOutcomes.unshift({
        id: `out-${sigId}`,
        signalId: sigId,
        symbol: r.symbol,
        strategyId,
        timeframe: tf,
        isDemo: false,
        evaluationStatus:
          signal.entryPrice && snapshot.stopLoss && snapshot.tp1 ? 'evaluating' : 'pending',
        evaluatedAt: null,
        referencePrice: signal.entryPrice,
        stopLossPrice: snapshot.stopLoss ?? null,
        tp1Price: snapshot.tp1 ?? null,
        tp2Price: snapshot.tp2 ?? null,
        tp3Price: snapshot.tp3 ?? null,
        maxFavorableMovePct: 0,
        maxAdverseMovePct: 0,
        finalReturnPct: 0,
        success: null,
        milestoneHit: null,
        durationSeconds: 0,
        marketRegime: (snapshot.marketRegime as MarketRegimeTag) || 'unknown',
        feePctIncluded: settings.successDefinition.defaultFeePct,
        slippagePctIncluded: settings.successDefinition.defaultSlippagePct,
        metrics: { initialScore: signal.score },
        createdAt: now,
        updatedAt: now,
      });

      createdAny = true;
    }

    // Never automatically purge historical signals — keep history intact!
    if (createdAny || results.length > 0) {
      this.persist();
    }
  }

  evaluateActiveRealOutcomes(livePrices: Map<string, number>, now = Date.now()): boolean {
    const def = this.state.platformSettings.successDefinition;
    const roundTripCostPct = def.defaultFeePct * 2 + def.defaultSlippagePct * 2;
    const maxEvalMs = def.maxEvaluationHours * 3_600_000;
    let changed = false;

    for (const outcome of this.state.signalOutcomes) {
      if (outcome.isDemo || outcome.evaluationStatus === 'completed') continue;
      const livePrice = livePrices.get(outcome.symbol);
      if (!livePrice || livePrice <= 0 || !outcome.referencePrice || outcome.referencePrice <= 0) {
        continue;
      }

      const rawPct = ((livePrice - outcome.referencePrice) / outcome.referencePrice) * 100;
      const prevMfe = outcome.maxFavorableMovePct ?? 0;
      const prevMae = outcome.maxAdverseMovePct ?? 0;
      const nextMfe = Math.max(prevMfe, Number(rawPct.toFixed(2)));
      const nextMae = Math.min(prevMae, Number(rawPct.toFixed(2)));

      if (nextMfe !== prevMfe || nextMae !== prevMae) {
        outcome.maxFavorableMovePct = nextMfe;
        outcome.maxAdverseMovePct = nextMae;
        outcome.durationSeconds = Math.max(0, Math.round((now - outcome.createdAt) / 1000));
        outcome.updatedAt = now;
        changed = true;
      }

      const sig = this.state.signals.find((s) => s.id === outcome.signalId);
      if (sig && !sig.isDemo) {
        sig.currentPrice = livePrice;
      }

      if (outcome.tp3Price && livePrice >= outcome.tp3Price) {
        outcome.evaluationStatus = 'completed';
        outcome.evaluatedAt = now;
        outcome.milestoneHit = 'tp3';
        outcome.finalReturnPct = Number((rawPct - roundTripCostPct).toFixed(2));
        outcome.success = true;
        outcome.durationSeconds = Math.max(1, Math.round((now - outcome.createdAt) / 1000));
        outcome.updatedAt = now;
        changed = true;
      } else if (outcome.tp1Price && livePrice >= outcome.tp1Price && outcome.milestoneHit === null) {
        outcome.milestoneHit = 'tp1';
        outcome.success = true;
        outcome.finalReturnPct = Number((rawPct - roundTripCostPct).toFixed(2));
        outcome.updatedAt = now;
        changed = true;
      } else if (outcome.stopLossPrice && livePrice <= outcome.stopLossPrice && outcome.milestoneHit === null) {
        outcome.evaluationStatus = 'completed';
        outcome.evaluatedAt = now;
        outcome.milestoneHit = 'sl';
        outcome.finalReturnPct = Number((rawPct - roundTripCostPct).toFixed(2));
        outcome.success = false;
        outcome.durationSeconds = Math.max(1, Math.round((now - outcome.createdAt) / 1000));
        outcome.updatedAt = now;
        if (sig && (sig.status === 'published' || sig.status === 'active')) {
          const prev = sig.status;
          sig.status = 'invalidated';
          sig.updatedAt = now;
          this.recordSignalEvent({
            signalId: sig.id,
            eventType: 'status_changed',
            previousStatus: prev,
            newStatus: 'invalidated',
            eventData: { reason: 'Stop-loss level reached', price: livePrice },
            actorUserId: null,
          });
        }
        changed = true;
      } else if (now - outcome.createdAt >= maxEvalMs) {
        outcome.evaluationStatus = 'completed';
        outcome.evaluatedAt = now;
        outcome.milestoneHit = outcome.milestoneHit || 'expired';
        outcome.finalReturnPct = Number((rawPct - roundTripCostPct).toFixed(2));
        outcome.success =
          outcome.milestoneHit === 'tp1' ||
          outcome.milestoneHit === 'tp2' ||
          outcome.milestoneHit === 'tp3' ||
          nextMfe >= def.minFavorablePct;
        outcome.durationSeconds = Math.max(1, Math.round((now - outcome.createdAt) / 1000));
        outcome.updatedAt = now;
        if (sig && (sig.status === 'published' || sig.status === 'active')) {
          const prev = sig.status;
          sig.status = 'expired';
          sig.updatedAt = now;
          this.recordSignalEvent({
            signalId: sig.id,
            eventType: 'status_changed',
            previousStatus: prev,
            newStatus: 'expired',
            eventData: { reason: 'Evaluation window expired' },
            actorUserId: null,
          });
        }
        changed = true;
      }
    }

    if (changed) this.persist();
    return changed;
  }

  // ---- Safe Member DTO Builder ----
  toMemberSignalDTO(sig: PlatformSignal): MemberSignalDTO {
    const strat = this.state.strategies.find((s) => s.strategyKey === sig.strategyId);
    const outcome = this.state.signalOutcomes.find((o) => o.signalId === sig.id);
    const showDetails = sig.visibility.showFullDetails !== false;

    const safeSnapshot: SignalSnapshot = {
      schemaVersion: 1,
      binanceUrl:
        sig.snapshot.binanceUrl ||
        `https://www.binance.com/en/trade/${sig.baseAsset}_USDT?type=spot`,
      ...(sig.snapshot.priceChangePercent !== undefined
        ? { priceChangePercent: sig.snapshot.priceChangePercent }
        : {}),
      ...(sig.snapshot.sparkline ? { sparkline: sig.snapshot.sparkline } : {}),
      ...(showDetails
        ? {
            rsi: sig.snapshot.rsi,
            macdHistogram: sig.snapshot.macdHistogram,
            macdLine: sig.snapshot.macdLine,
            volumeRatio20: sig.snapshot.volumeRatio20,
            takerBuyPct: sig.snapshot.takerBuyPct,
            bbWidthPercentile: sig.snapshot.bbWidthPercentile,
            entryPrice: sig.snapshot.entryPrice,
            stopLoss: sig.snapshot.stopLoss,
            tp1: sig.snapshot.tp1,
            tp2: sig.snapshot.tp2,
            tp3: sig.snapshot.tp3,
            riskRewardRatio: sig.snapshot.riskRewardRatio,
            riskLevel: sig.snapshot.riskLevel,
            reasonsAr: sig.snapshot.reasonsAr,
            reasonsEn: sig.snapshot.reasonsEn,
            warningsAr: sig.snapshot.warningsAr,
            warningsEn: sig.snapshot.warningsEn,
            telegramAlertType: sig.snapshot.telegramAlertType,
            telegramAlertTypeAr: sig.snapshot.telegramAlertTypeAr,
            telegramStatus: sig.snapshot.telegramStatus,
            telegramStatusAr: sig.snapshot.telegramStatusAr,
            indicatorsSummary: sig.snapshot.indicatorsSummary,
            reason: sig.snapshot.reason,
            reasonAr: sig.snapshot.reasonAr,
            riskFactors: sig.snapshot.riskFactors,
            riskFactorsAr: sig.snapshot.riskFactorsAr,
            reliabilityLabel: sig.snapshot.reliabilityLabel,
            strategySummary: sig.snapshot.strategySummary,
            entryProximity: sig.snapshot.entryProximity,
            tradesSurgeRatio: sig.snapshot.tradesSurgeRatio,
            spreadPct: sig.snapshot.spreadPct,
            alignedStrategiesCount: sig.snapshot.alignedStrategiesCount,
            totalStrategies: sig.snapshot.totalStrategies,
            closedCandlePrice: sig.snapshot.closedCandlePrice,
            ladderLabelAr: sig.snapshot.ladderLabelAr,
            ladderLabelEn: sig.snapshot.ladderLabelEn,
            telegramDeliveryConfirmed: sig.snapshot.telegramDeliveryConfirmed,
            telegramDeliveredAt: sig.snapshot.telegramDeliveredAt,
            candles: sig.snapshot.candles,
            strategyVotes: sig.snapshot.strategyVotes,
          }
        : {}),
    };

    return {
      id: sig.id,
      symbol: sig.symbol,
      baseAsset: sig.baseAsset,
      strategyId: sig.strategyId,
      strategyLabelAr: strat?.nameAr || sig.strategyId,
      strategyLabelEn: strat?.nameEn || sig.strategyId,
      timeframe: sig.timeframe,
      detectedAt: sig.detectedAt,
      publishedAt: sig.publishedAt,
      updatedAt: sig.updatedAt,
      status: sig.status,
      score: sig.score,
      entryPrice: sig.entryPrice,
      currentPrice: sig.currentPrice,
      priceChangePercent: sig.snapshot.priceChangePercent ?? null,
      isDemo: sig.isDemo,
      customTitle: sig.visibility.customTitle,
      showFullDetails: showDetails,
      binanceUrl:
        sig.snapshot.binanceUrl ||
        `https://www.binance.com/en/trade/${sig.baseAsset}_USDT?type=spot`,
      snapshot: safeSnapshot,
      outcomeSummary: outcome
        ? {
            evaluationStatus: outcome.evaluationStatus,
            milestoneHit: outcome.milestoneHit,
            maxFavorableMovePct: outcome.maxFavorableMovePct,
            finalReturnPct: outcome.finalReturnPct,
            success: outcome.success,
          }
        : undefined,
    };
  }

  listSignalsForUser(user: PlatformUser, opts?: { includePast?: boolean }): MemberSignalDTO[] {
    const isDemoUser = user.role === 'demo';
    const allowedStatuses = new Set<SignalLifecycleStatus>(
      opts?.includePast
        ? ['published', 'active', 'weakened', 'review', 'expired', 'invalidated']
        : ['published', 'active', 'weakened', 'review']
    );
    const hiddenMarketSet = new Set(
      this.state.markets
        .filter((m) => !m.isEnabled || !m.isVisibleToMembers)
        .map((m) => m.symbol)
    );
    const marketMap = new Map(this.state.markets.map((m) => [m.symbol, m]));

    return this.state.signals
      .filter((s) => {
        // Strict Demo vs Real Isolation
        if (isDemoUser && !s.isDemo) return false;
        if (!isDemoUser && s.isDemo) return false;
        if (!allowedStatuses.has(s.status)) return false;
        if (s.visibility.customTitle?.includes('TELEGRAM TEST')) return false;
        if (!isDemoUser && hiddenMarketSet.has(s.symbol)) return false;

        if (user.role === 'member' && user.groupId) {
          if (
            s.visibility.visibleGroupIds.length > 0 &&
            !s.visibility.visibleGroupIds.includes(user.groupId)
          ) {
            return false;
          }
          const m = marketMap.get(s.symbol);
          if (m && m.allowedTimeframes.length > 0 && !m.allowedTimeframes.includes(s.timeframe)) {
            return false;
          }
        }
        return true;
      })
      .sort((a, b) => b.score - a.score || b.detectedAt - a.detectedAt)
      .map((s) => this.toMemberSignalDTO(s));
  }

  getMemberSignalById(user: PlatformUser, signalId: string): MemberSignalDTO | null {
    const allAllowed = this.listSignalsForUser(user, { includePast: true });
    return allAllowed.find((s) => s.id === signalId) || null;
  }

  // ---- Member Page Config (Draft, Preview, Publish, Restore) ----
  getMemberPageConfigRecord(): MemberPageConfigRecord {
    return structuredClone(this.state.memberPageConfig);
  }

  getPublishedMemberPageConfig(): MemberPageConfig {
    return structuredClone(this.state.memberPageConfig.publishedConfig);
  }

  saveMemberPageDraft(
    rawConfig: Partial<MemberPageConfig>,
    actor: { id: string; username: string; ipHash: string }
  ): MemberPageConfigRecord {
    const normalized = normalizeMemberPageConfig(rawConfig);
    this.state.memberPageConfig.draftConfig = normalized;
    this.state.memberPageConfig.updatedAt = Date.now();
    this.state.memberPageConfig.updatedBy = actor.username;
    this.addAuditLog({
      actorUserId: actor.id,
      actorUsername: actor.username,
      action: 'member_page.save_draft',
      targetType: 'member_page_config',
      targetId: this.state.memberPageConfig.id,
      summary: 'Saved Member Page draft configuration',
      details: { accentColor: normalized.general.accentColor, template: normalized.cards.template },
      ipHash: actor.ipHash,
    });
    this.persist();
    return this.getMemberPageConfigRecord();
  }

  publishMemberPageConfig(
    note: string,
    actor: { id: string; username: string; ipHash: string }
  ): MemberPageConfigRecord {
    const now = Date.now();
    const published = normalizeMemberPageConfig(this.state.memberPageConfig.draftConfig);
    this.state.memberPageConfig.publishedConfig = structuredClone(published);
    this.state.memberPageConfig.updatedAt = now;
    this.state.memberPageConfig.updatedBy = actor.username;
    this.state.memberPageConfig.versions.unshift({
      versionId: `v-${now}`,
      savedAt: now,
      savedBy: actor.username,
      note: String(note || 'Published member layout').slice(0, 140),
      config: structuredClone(published),
    });
    if (this.state.memberPageConfig.versions.length > 30) {
      this.state.memberPageConfig.versions.length = 30;
    }
    this.addAuditLog({
      actorUserId: actor.id,
      actorUsername: actor.username,
      action: 'member_page.publish',
      targetType: 'member_page_config',
      targetId: this.state.memberPageConfig.id,
      summary: `Published Member Page layout (${note || 'update'})`,
      details: { versionsCount: this.state.memberPageConfig.versions.length },
      ipHash: actor.ipHash,
    });
    this.persist();
    return this.getMemberPageConfigRecord();
  }

  restoreMemberPageConfig(
    versionId: string | undefined,
    actor: { id: string; username: string; ipHash: string }
  ): { ok: true; record: MemberPageConfigRecord } | { ok: false; error: string } {
    const target = versionId
      ? this.state.memberPageConfig.versions.find((v) => v.versionId === versionId)
      : this.state.memberPageConfig.versions[1] || this.state.memberPageConfig.versions[0];
    if (!target) {
      return { ok: false, error: 'Version not found to restore' };
    }
    const now = Date.now();
    const restored = normalizeMemberPageConfig(target.config);
    this.state.memberPageConfig.draftConfig = structuredClone(restored);
    this.state.memberPageConfig.publishedConfig = structuredClone(restored);
    this.state.memberPageConfig.updatedAt = now;
    this.state.memberPageConfig.updatedBy = actor.username;
    this.addAuditLog({
      actorUserId: actor.id,
      actorUsername: actor.username,
      action: 'member_page.restore',
      targetType: 'member_page_config',
      targetId: target.versionId,
      summary: `Restored Member Page layout to version ${target.versionId}`,
      details: { versionId: target.versionId },
      ipHash: actor.ipHash,
    });
    this.persist();
    return { ok: true, record: this.getMemberPageConfigRecord() };
  }

  // ---- Strategy Intelligence Center (Strictly excludes isDemo === true!) ----
  listStrategies(): PlatformStrategy[] {
    return structuredClone(this.state.strategies);
  }

  updateStrategy(
    idOrKey: string,
    patch: {
      isEnabled?: boolean;
      status?: UnifiedStrategyLifecycleStatus;
      config?: Record<string, unknown>;
      version?: string;
      note?: string;
    },
    actor: { id: string; username: string; ipHash: string }
  ): PlatformStrategy | null {
    const strat = this.state.strategies.find(
      (s) => s.id === idOrKey || s.strategyKey === idOrKey
    );
    if (!strat) return null;
    if (patch.status) {
      strat.status = patch.status;
      strat.isEnabled = patch.status === 'ACTIVE' || patch.status === 'TESTING';
    } else if (typeof patch.isEnabled === 'boolean') {
      strat.isEnabled = patch.isEnabled;
      strat.status = patch.isEnabled ? 'ACTIVE' : 'DISABLED';
    }
    if (patch.config && typeof patch.config === 'object') {
      strat.config = { ...strat.config, ...patch.config };
    }
    if (typeof patch.version === 'string' && patch.version.trim()) {
      strat.version = patch.version.trim().slice(0, 24);
    }
    const now = Date.now();
    strat.updatedAt = now;
    const history = Array.isArray(strat.versionHistory) ? [...strat.versionHistory] : [];
    const note =
      typeof patch.note === 'string' && patch.note.trim()
        ? patch.note.trim().slice(0, 200)
        : `Updated to ${strat.status || (strat.isEnabled ? 'ACTIVE' : 'DISABLED')}`;
    history.unshift({
      version: strat.version,
      updatedAt: now,
      updatedBy: actor.username,
      note,
      status: strat.status || (strat.isEnabled ? 'ACTIVE' : 'DISABLED'),
      configSnapshot: { ...strat.config },
    });
    strat.versionHistory = history.slice(0, 25);

    this.addAuditLog({
      actorUserId: actor.id,
      actorUsername: actor.username,
      action: 'strategy.update',
      targetType: 'strategy',
      targetId: strat.id,
      summary: `Updated strategy ${strat.strategyKey} (status=${strat.status}, v=${strat.version})`,
      details: {
        strategyKey: strat.strategyKey,
        status: strat.status,
        isEnabled: strat.isEnabled,
        version: strat.version,
        note,
      },
      ipHash: actor.ipHash,
    });
    this.persist();
    void syncProStateToDatabase(platformDatabase, this.state);
    return structuredClone(strat);
  }

  getStrategyIntelligenceSummary(): {
    minSampleSize: number;
    successDefinition: PlatformSettings['successDefinition'];
    totalRealSignals: number;
    publishedRealSignals: number;
    completedOutcomes: number;
    excludedDemoSignalsCount: number;
    bestStrategyCandidate: {
      strategyId: string;
      winRatePct: number;
      completedCount: number;
    } | null;
    insufficientSampleWarning: boolean;
    strategies: StrategyIntelligenceRow[];
    recommendations: StrategyRecommendation[];
    recentBacktests: PlatformBacktestRun[];
  } {
    const minSample = this.state.platformSettings.minSampleSizeForComparison;
    const realSignals = this.state.signals.filter((s) => !s.isDemo);
    const demoSignalsCount = this.state.signals.filter((s) => s.isDemo).length;
    const realOutcomes = this.state.signalOutcomes.filter((o) => !o.isDemo);

    const rows: StrategyIntelligenceRow[] = this.state.strategies.map((strat) => {
      const sSignals = realSignals.filter((s) => s.strategyId === strat.strategyKey);
      const sOutcomes = realOutcomes.filter((o) => o.strategyId === strat.strategyKey);
      const completed = sOutcomes.filter((o) => o.evaluationStatus === 'completed');
      const incomplete = sOutcomes.filter(
        (o) => o.evaluationStatus === 'pending' || o.evaluationStatus === 'evaluating'
      );
      const insufficient = sOutcomes.filter((o) => o.evaluationStatus === 'insufficient_data');
      const wins = completed.filter((o) => o.success === true);

      const completedCount = completed.length;
      const winRatePct =
        completedCount > 0 ? Number(((wins.length / completedCount) * 100).toFixed(1)) : null;

      const avgOrNull = (vals: Array<number | null>): number | null => {
        const clean = vals.filter((v): v is number => v !== null && Number.isFinite(v));
        if (clean.length === 0) return null;
        return Number((clean.reduce((a, b) => a + b, 0) / clean.length).toFixed(2));
      };

      const times = sSignals.map((s) => s.detectedAt);
      const tfGroups = new Map<Timeframe, SignalOutcomeRecord[]>();
      const regGroups = new Map<MarketRegimeTag, SignalOutcomeRecord[]>();
      const symGroups = new Map<string, SignalOutcomeRecord[]>();

      for (const o of sOutcomes) {
        tfGroups.set(o.timeframe, [...(tfGroups.get(o.timeframe) || []), o]);
        regGroups.set(o.marketRegime, [...(regGroups.get(o.marketRegime) || []), o]);
        symGroups.set(o.symbol, [...(symGroups.get(o.symbol) || []), o]);
      }

      return {
        strategyId: strat.strategyKey,
        nameAr: strat.nameAr,
        nameEn: strat.nameEn,
        version: strat.version,
        isEnabled: strat.isEnabled,
        discoveredCount: sSignals.length,
        publishedCount: sSignals.filter((s) => s.publishedAt !== null).length,
        completedCount,
        incompleteCount: incomplete.length,
        insufficientDataCount: insufficient.length,
        successCount: wins.length,
        winRatePct,
        sampleSufficient: completedCount >= minSample,
        periodStart: times.length ? Math.min(...times) : null,
        periodEnd: times.length ? Math.max(...times) : null,
        avgFinalReturnPct: avgOrNull(completed.map((o) => o.finalReturnPct)),
        avgMaxFavorablePct: avgOrNull(completed.map((o) => o.maxFavorableMovePct)),
        avgMaxAdversePct: avgOrNull(completed.map((o) => o.maxAdverseMovePct)),
        avgDurationSeconds: avgOrNull(completed.map((o) => o.durationSeconds)),
        byTimeframe: Array.from(tfGroups.entries()).map(([timeframe, items]) => {
          const comp = items.filter((x) => x.evaluationStatus === 'completed');
          const w = comp.filter((x) => x.success === true);
          return {
            timeframe,
            total: items.length,
            completed: comp.length,
            winRatePct: comp.length > 0 ? Number(((w.length / comp.length) * 100).toFixed(1)) : null,
            avgMfePct: avgOrNull(comp.map((x) => x.maxFavorableMovePct)),
          };
        }),
        byRegime: Array.from(regGroups.entries()).map(([regime, items]) => {
          const comp = items.filter((x) => x.evaluationStatus === 'completed');
          const w = comp.filter((x) => x.success === true);
          return {
            regime,
            total: items.length,
            completed: comp.length,
            winRatePct: comp.length > 0 ? Number(((w.length / comp.length) * 100).toFixed(1)) : null,
          };
        }),
        bySymbol: Array.from(symGroups.entries())
          .map(([symbol, items]) => {
            const comp = items.filter((x) => x.evaluationStatus === 'completed');
            const w = comp.filter((x) => x.success === true);
            return {
              symbol,
              total: items.length,
              completed: comp.length,
              winRatePct: comp.length > 0 ? Number(((w.length / comp.length) * 100).toFixed(1)) : null,
            };
          })
          .slice(0, 15),
      };
    });

    const eligibleLeaders = rows.filter(
      (r) => r.sampleSufficient && r.winRatePct !== null
    );
    eligibleLeaders.sort((a, b) => (b.winRatePct ?? 0) - (a.winRatePct ?? 0));
    const best = eligibleLeaders[0]
      ? {
          strategyId: eligibleLeaders[0].strategyId,
          winRatePct: eligibleLeaders[0].winRatePct!,
          completedCount: eligibleLeaders[0].completedCount,
        }
      : null;

    const recommendations: StrategyRecommendation[] = [];
    for (const r of rows) {
      const customDecision = this.state.recommendations.find((rec) => rec.strategyId === r.strategyId);
      if (r.completedCount >= minSample && r.winRatePct !== null && r.winRatePct < 45) {
        recommendations.push(
          customDecision || {
            id: `rec-${r.strategyId}-lowwin`,
            strategyId: r.strategyId,
            severity: 'warn',
            titleAr: `مراجعة شروط ${r.nameAr}`,
            titleEn: `Review criteria for ${r.nameEn}`,
            summaryAr: `نسبة النجاح (${r.winRatePct}%) أقل من 45% عبر عينة ${r.completedCount} إشارة مكتملة. يُنصح برفع الحد الأدنى للتقييم أو اختبارها في Backtest قبل أي تعديل.`,
            summaryEn: `Win rate (${r.winRatePct}%) is below 45% over ${r.completedCount} completed outcomes. Review filters manually; no automatic changes applied.`,
            sampleSize: r.completedCount,
            requiresAdminApproval: true,
            status: 'pending',
          }
        );
      } else if (r.discoveredCount > 0 && r.completedCount < minSample) {
        recommendations.push({
          id: `rec-${r.strategyId}-sample`,
          strategyId: r.strategyId,
          severity: 'info',
          titleAr: `عينة غير كافية — ${r.nameAr}`,
          titleEn: `Insufficient sample — ${r.nameEn}`,
          summaryAr: `تتوفر ${r.completedCount} نتائج مكتملة فقط من أصل ${minSample} مطلوبة للمقارنة العادلة.`,
          summaryEn: `Only ${r.completedCount}/${minSample} completed outcomes collected; withholding comparative ranking.`,
          sampleSize: r.completedCount,
          requiresAdminApproval: true,
          status: 'pending',
        });
      }
    }

    return {
      minSampleSize: minSample,
      successDefinition: structuredClone(this.state.platformSettings.successDefinition),
      totalRealSignals: realSignals.length,
      publishedRealSignals: realSignals.filter((s) => s.publishedAt !== null).length,
      completedOutcomes: realOutcomes.filter((o) => o.evaluationStatus === 'completed').length,
      excludedDemoSignalsCount: demoSignalsCount,
      bestStrategyCandidate: best,
      insufficientSampleWarning: best === null,
      strategies: rows,
      recommendations,
      recentBacktests: structuredClone(this.state.backtestRuns.slice(0, 20)),
    };
  }

  recordBacktestRun(run: Omit<PlatformBacktestRun, 'id' | 'createdAt'>): PlatformBacktestRun {
    const entry: PlatformBacktestRun = {
      ...run,
      id: `bt-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
      createdAt: Date.now(),
    };
    this.state.backtestRuns.unshift(entry);
    if (this.state.backtestRuns.length > 100) {
      this.state.backtestRuns.length = 100;
    }
    this.persist();
    return structuredClone(entry);
  }

  listRealOutcomes(strategyId?: string): SignalOutcomeRecord[] {
    return this.state.signalOutcomes
      .filter((o) => !o.isDemo && (!strategyId || o.strategyId === strategyId))
      .sort((a, b) => b.createdAt - a.createdAt)
      .map((o) => structuredClone(o));
  }

  // ---- Demo Management ----
  getDemoConfig(): DemoConfig {
    return structuredClone(this.state.demoConfig);
  }

  updateDemoConfig(
    patch: Partial<DemoConfig>,
    actor: { id: string; username: string; ipHash: string }
  ): DemoConfig {
    this.state.demoConfig = {
      ...this.state.demoConfig,
      ...patch,
    };
    if (!this.state.demoConfig.enabled) {
      this.state.sessions = this.state.sessions.filter((s) => s.role !== 'demo');
    }
    this.addAuditLog({
      actorUserId: actor.id,
      actorUsername: actor.username,
      action: 'demo.config_update',
      targetType: 'demo',
      targetId: 'demo-config',
      summary: `Updated Demo settings (enabled=${this.state.demoConfig.enabled})`,
      details: scrubAuditDetails(patch as Record<string, unknown>),
      ipHash: actor.ipHash,
    });
    this.persist();
    return this.getDemoConfig();
  }

  resetDemoData(actor: { id: string; username: string; ipHash: string }): {
    demoSignalsCount: number;
    lastResetAt: number;
  } {
    const now = Date.now();
    this.state.signals = this.state.signals.filter((s) => !s.isDemo);
    this.state.signalOutcomes = this.state.signalOutcomes.filter((o) => !o.isDemo);
    const demoSignalIds = new Set(
      this.state.signalEvents
        .filter((e) => (e.eventData as { isDemo?: boolean })?.isDemo)
        .map((e) => e.id)
    );
    this.state.signalEvents = this.state.signalEvents.filter((e) => !demoSignalIds.has(e.id));

    const fresh = createDemoSeedData(now);
    this.state.signals.unshift(...fresh.signals);
    this.state.signalOutcomes.unshift(...fresh.outcomes);
    this.state.signalEvents.unshift(...fresh.events);
    this.state.demoConfig.lastResetAt = now;

    this.addAuditLog({
      actorUserId: actor.id,
      actorUsername: actor.username,
      action: 'demo.reset',
      targetType: 'demo',
      targetId: 'demo-records',
      summary: `Reset isolated Demo dataset (${fresh.signals.length} demo signals)`,
      details: { count: fresh.signals.length },
      ipHash: actor.ipHash,
    });
    this.persist();
    return { demoSignalsCount: fresh.signals.length, lastResetAt: now };
  }

  // ---- Platform Settings, Audit & Backup Export ----
  getPlatformSettings(): PlatformSettings {
    return structuredClone(this.state.platformSettings);
  }

  updatePlatformSettings(
    patch: Partial<PlatformSettings>,
    actor: { id: string; username: string; ipHash: string }
  ): PlatformSettings {
    this.state.platformSettings = {
      ...this.state.platformSettings,
      ...patch,
      authMode: 'private_admin_managed', // enforced decision: never allow public signup
      successDefinition: {
        ...this.state.platformSettings.successDefinition,
        ...(patch.successDefinition || {}),
      },
    };
    this.addAuditLog({
      actorUserId: actor.id,
      actorUsername: actor.username,
      action: 'platform.settings_update',
      targetType: 'platform_settings',
      targetId: 'global',
      summary: 'Updated global platform governance settings',
      details: scrubAuditDetails(patch as Record<string, unknown>),
      ipHash: actor.ipHash,
    });
    this.persist();
    return this.getPlatformSettings();
  }

  addAuditLog(entry: Omit<AuditLogEntry, 'id' | 'createdAt'>): void {
    this.state.auditLogs.unshift({
      ...entry,
      details: scrubAuditDetails(entry.details || {}),
      id: `aud-${Date.now()}-${Math.floor(Math.random() * 10000)}`,
      createdAt: Date.now(),
    });
    if (this.state.auditLogs.length > 2000) {
      this.state.auditLogs.length = 2000;
    }
    this.persist();
  }

  listAuditLogs(limit = 200): AuditLogEntry[] {
    return structuredClone(this.state.auditLogs.slice(0, Math.min(500, Math.max(1, limit))));
  }

  getDataArchiveSummary() {
    const realSignals = this.state.signals.filter((s) => !s.isDemo);
    const demoSignals = this.state.signals.filter((s) => s.isDemo);
    const realOutcomes = this.state.signalOutcomes.filter((o) => !o.isDemo);
    return {
      storageEngine: 'Atomic JSON Store (Cloud SQL disabled per operator choice)',
      filePath: path.relative(process.cwd(), this.filePath),
      counts: {
        users: this.state.users.length,
        activeSessions: this.state.sessions.filter((s) => s.expiresAt > Date.now()).length,
        groups: this.state.memberGroups.length,
        markets: this.state.markets.length,
        strategies: this.state.strategies.length,
        realSignals: realSignals.length,
        demoSignals: demoSignals.length,
        signalEvents: this.state.signalEvents.length,
        realOutcomes: realOutcomes.length,
        auditLogs: this.state.auditLogs.length,
        backtestRuns: this.state.backtestRuns.length,
      },
      latestBackupExportNote:
        'Use sanitized export below to archive users (without password hashes), markets, signals, outcomes, and layout config.',
    };
  }

  exportSanitizedBackup() {
    return {
      exportedAt: Date.now(),
      schemaVersion: this.state.schemaVersion,
      users: this.listUsers(), // never includes passwordHash
      memberGroups: this.listGroups(),
      markets: this.listMarkets(),
      strategies: this.listStrategies(),
      signals: structuredClone(this.state.signals),
      signalEvents: structuredClone(this.state.signalEvents),
      signalOutcomes: structuredClone(this.state.signalOutcomes),
      memberPageConfig: this.getMemberPageConfigRecord(),
      platformSettings: this.getPlatformSettings(),
      demoConfig: this.getDemoConfig(),
    };
  }
}

export const platformStore = new PlatformStore();