import {
  Activity,
  ArrowUpRight,
  Award,
  BarChart3,
  Bot,
  Coins,
  Cpu,
  Crosshair,
  Crown,
  Eye,
  Flame,
  FlaskConical,
  Gauge,
  KeyRound,
  LineChart,
  Minus,
  Play,
  Plus,
  Radar,
  RefreshCw,
  Rocket,
  RotateCcw,
  Shield,
  ShieldAlert,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  Square,
  Target,
  TrendingUp,
  Zap,
} from 'lucide-react';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { safeFetchJson } from '../engine/binanceClient.ts';
import { isPaperPositionOpen, normalizePaperPortfolioState } from '../engine/paperTrading.ts';
import {
  evaluateAutoBotInspectionList,
  evaluateQueuedAutoOpportunities,
  extractMonitoredAutoWatchlist,
  extractTopStrategyOpportunities,
  isFamousVolatileScalpPair,
  normalizeUsdtSymbol,
  resolveAdaptiveOrderSizeForBalance,
  validateAutoTradingBalanceGate,
  type AutoOpportunityFilterSummary,
  type AutoScannerStage,
} from '../engine/scalpingAuto.ts';
import type {
  AutoInspectedCoin,
  BtcRegimeSnapshot,
  Language,
  MonitoredAutoCoin,
  PaperAutoStrategyMode,
  PaperExecutionMode,
  PaperPortfolioConfig,
  PaperPortfolioState,
  PaperPortfolioStats,
  PaperPositionStatus,
  PaperStrategyOpportunity,
  QueuedAutoOpportunity,
  SuggestedScalpCoin,
  Timeframe,
  UnifiedScanResult,
} from '../engine/types.ts';
import { formatDateTime, formatPrice } from '../utils/format.ts';
import { ApiKeyManager } from './ApiKeyManager.tsx';

export interface BinanceSpotStatus {
  configured: boolean;
  source?: 'custom' | 'env' | 'none';
  maskedKey: string | null;
  testnet: boolean;
  canTrade: boolean;
  usdtFreeBalance: number | null;
  lastCheckedAt: number | null;
  error: string | null;
}

export interface LiveProtectionGuardUiStatus {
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

export interface PaperAutoTradingStatus {
  enabled: boolean;
  executionMode?: PaperExecutionMode;
  dailyLossUsd?: number;
  dailyLossLimitUsd?: number;
  dailyLossTriggered?: boolean;
  dailyProfitTargetUsd?: number;
  maxConsecutiveLosses?: number;
  stagnantExitMinutes?: number;
  makerEntryChaseEnabled?: boolean;
  dynamicSizingEnabled?: boolean;
  prioritizeVerifiedSignals?: boolean;
  enforceTargetProfitForSignals?: boolean;
  earlyMomentumEntryEnabled?: boolean;
  verifiedSignalsCount?: number;
  protectionGuard?: LiveProtectionGuardUiStatus | null;
  scannedResults: number;
  strategyQualified: number;
  freshTickers: number;
  priceAligned: number;
  cooldownPassed: number;
  lastSkipReason: string;
  lastError: string | null;
  lastOpenedSymbol: string | null;
  lastOpenedAt?: number | null;
  lastScanAt?: number | null;
  autoStrategyMode?: PaperAutoStrategyMode;
  minEntryScore?: number;
  stopLossEnabled?: boolean;
  trailingStopEnabled?: boolean;
  respectBtcGuard?: boolean;
  useAdaptiveTargets?: boolean;
  targetMode?: 'technical' | 'percentage';
  useMakerLimitExit?: boolean;
  trailingTakeProfitEnabled?: boolean;
  trailingTakeProfitPullbackPct?: number;
  smartDcaEnabled?: boolean;
  smartDcaTriggerPct?: number;
  smartDcaMaxAdds?: number;
  preExecOrderbookGuardEnabled?: boolean;
  reconciliationLastAt?: number | null;
  reconciliationSummary?: string | null;
  lossCooldownMinutes?: number;
  pinnedScalpEnabled?: boolean;
  pinnedScalpSymbol?: string;
  pinnedScalpProfitPct?: number;
  pinnedScalpAutoRotate?: boolean;
  intelligentRotationEnabled?: boolean;
  waitingEntryTarget?: {
    symbol: string;
    livePrice: number;
    entryPrice: number;
    distancePct: number;
    score: number;
    intelScore?: number;
    pillarsPassed?: number;
    pillarsTotal?: number;
    strategyLabelAr?: string;
    strategyLabelEn?: string;
    selectionSource?: 'smart_algorithm' | 'manual';
    reasonAr: string;
    reasonEn: string;
  } | null;
  btcRegime?: {
    regime: 'risk_on' | 'caution' | 'risk_off';
    labelAr: string;
    labelEn: string;
    change1hPct: number;
    blockNewAltcoinAlerts: boolean;
  } | null;
  filterSummary?: AutoOpportunityFilterSummary;
  btcAltBlocked?: boolean;
  btcBlockedCount?: number;
  monitoredCoins?: MonitoredAutoCoin[];
  inspectedCandidates?: AutoInspectedCoin[];
  autoSelectedLeader?: AutoInspectedCoin | null;
  topOpportunities?: PaperStrategyOpportunity[];
  suggestedScalpCoins?: SuggestedScalpCoin[];
  queuedOpportunities?: QueuedAutoOpportunity[];
  smartScalpCandidates?: Array<{
    symbol: string;
    baseAsset: string;
    timeframe: Timeframe;
    smartScore: number;
    intelScore: number;
    scalpScore: number;
    strategyKey: string;
    strategyLabelAr: string;
    strategyLabelEn: string;
    signalOrigin?: 'telegram_verified' | 'intelligence_center' | 'smart_algorithm';
    alignedStrategiesCount: number;
    pillarsPassed: number;
    pillarsTotal: number;
    eligibleForIntelligence: boolean;
    price: number;
    entryPrice: number;
    suggestedProfitPct: number;
    targetProfitPct?: number;
    projectedMovePct?: number;
    selectionTier?: 'tier1_confluence' | 'tier2_target_capable';
    reasonAr: string;
    reasonEn: string;
  }>;
  conditionScanner?: {
    stage: AutoScannerStage;
    shouldExecute: boolean;
    balanceConfirmed: boolean;
    availableUsdt: number | null;
    requiredOrderUsd: number;
    strategyThreshold: number;
    thresholdMetCount: number;
    targetSymbol: string | null;
    livePrice: number | null;
    optimalEntryPrice: number | null;
    distancePct: number | null;
    candidateScore: number | null;
    snipeState: string | null;
    reasonAr: string;
    reasonEn: string;
  };
}

interface PaperPortfolioViewProps {
  portfolio: PaperPortfolioState;
  stats: PaperPortfolioStats;
  autoTradingStatus?: PaperAutoTradingStatus | null;
  binanceSpotStatus?: BinanceSpotStatus | null;
  btcRegime?: BtcRegimeSnapshot | null;
  scanResults?: UnifiedScanResult[];
  lang: Language;
  onUpdateConfig: (
    patch: Partial<PaperPortfolioConfig>
  ) => Promise<{ ok: boolean; error?: string } | void>;
  onOpenOpportunity?: (
    opp: PaperStrategyOpportunity
  ) => Promise<{ ok: boolean; error?: string }>;
  onClosePosition: (id: string) => Promise<{ ok: boolean; error?: string } | void>;
  onResetPortfolio: (startingBalanceUsd?: number) => Promise<void>;
  onOpenChart: (symbol: string, tf?: Timeframe) => void;
  onTriggerScan?: () => Promise<void>;
  onRefreshBinanceStatus?: (forceRefresh?: boolean) => Promise<void>;
  onGoToRadar?: () => void;
}

type SettingsModalTab = 'basic' | 'live_addons' | 'risk' | 'backtest';
type WatchlistFilter = 'all' | 'ready' | 'waiting' | 'blocked';
type InspectionFilter = 'all' | 'elite' | 'ready' | 'waiting' | 'famous';
type InspectionSort = 'importance' | 'profit' | 'strength' | 'entry_readiness';

function getStatusLabel(status: PaperPositionStatus, isAr: boolean): { label: string; cls: string } {
  switch (status) {
    case 'open':
      return { label: isAr ? 'مفتوحة' : 'Open', cls: 'text-sky-300' };
    case 'tp1_partial':
      return { label: isAr ? 'هدف 1 + تأمين' : 'TP1 + Trail', cls: 'text-emerald-300' };
    case 'tp2_partial':
      return { label: isAr ? 'هدف 2' : 'TP2 Hit', cls: 'text-emerald-400' };
    case 'closed_tp3':
      return { label: isAr ? 'ربح محقق' : 'Target Hit', cls: 'text-emerald-400' };
    case 'closed_breakeven':
      return { label: isAr ? 'تأمين / تعادل' : 'Trailed BE', cls: 'text-emerald-300' };
    case 'closed_sl':
      return { label: isAr ? 'وقف خسارة' : 'Stop Loss', cls: 'text-rose-400' };
    case 'closed_manual':
      return { label: isAr ? 'إغلاق / تدوير' : 'Closed', cls: 'text-slate-300' };
  }
}

function formatDurationShort(openedAt: number, nowMs: number, isAr: boolean): string {
  const mins = Math.max(0, Math.floor((nowMs - openedAt) / 60_000));
  if (mins < 60) return isAr ? `منذ ${mins} د` : `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  const rem = mins % 60;
  return isAr ? `منذ ${hrs}س ${rem}د` : `${hrs}h ${rem}m ago`;
}

function getOriginMeta(
  origin: QueuedAutoOpportunity['signalOrigin'] | string | undefined,
  stageStr: string | undefined,
  isAr: boolean
): { label: string; cls: string } {
  const upper = (stageStr || '').toUpperCase();
  if (origin === 'telegram_verified' || upper.includes('TG_')) {
    return {
      label: isAr ? 'تليجرام موثق' : 'Telegram Verified',
      cls: 'text-[#F0B90B]',
    };
  }
  if (origin === 'intelligence_center' || upper.includes('INTEL')) {
    return {
      label: isAr ? 'مركز الذكاء' : 'Intel Center',
      cls: 'text-sky-300',
    };
  }
  return {
    label: isAr ? 'خوارزمية القنص' : 'Sniper Engine',
    cls: 'text-emerald-300',
  };
}

const LivePriceReadout: React.FC<{
  price: number;
  baseClassName?: string;
}> = ({ price, baseClassName = 'text-white' }) => {
  const prevRef = useRef<number>(price);
  const [flash, setFlash] = useState<'up' | 'down' | null>(null);

  useEffect(() => {
    const prev = prevRef.current;
    if (price !== prev && prev > 0 && Number.isFinite(price)) {
      setFlash(price > prev ? 'up' : 'down');
      prevRef.current = price;
      const timer = window.setTimeout(() => setFlash(null), 320);
      return () => window.clearTimeout(timer);
    }
    prevRef.current = price;
  }, [price]);

  const colorCls =
    flash === 'up' ? 'text-emerald-400' : flash === 'down' ? 'text-rose-400' : baseClassName;

  return (
    <span className={`font-mono tabular-nums transition-colors duration-200 ${colorCls}`}>
      ${formatPrice(price)}
    </span>
  );
};

export const PaperPortfolioView: React.FC<PaperPortfolioViewProps> = ({
  portfolio: rawPortfolio,
  stats,
  autoTradingStatus,
  binanceSpotStatus,
  btcRegime,
  scanResults = [],
  lang,
  onUpdateConfig,
  onOpenOpportunity,
  onClosePosition,
  onResetPortfolio,
  onOpenChart,
  onTriggerScan,
  onRefreshBinanceStatus,
  onGoToRadar,
}) => {
  const portfolio = useMemo(() => normalizePaperPortfolioState(rawPortfolio), [rawPortfolio]);
  const isAr = lang === 'ar';

  // Config drafts (edited inside the spacious popup settings modal)
  const [sizeUsdDraft, setSizeUsdDraft] = useState<number>(portfolio.config.positionSizeUsd ?? 100);
  const [maxSingleOrderDraft, setMaxSingleOrderDraft] = useState<number>(
    portfolio.config.maxSingleOrderUsd ?? 250
  );
  const [targetPctDraft, setTargetPctDraft] = useState<number>(portfolio.config.targetProfitPct ?? 2);
  const [scalpProfitDraft, setScalpProfitDraft] = useState<number>(
    portfolio.config.pinnedScalpProfitPct ?? 1.2
  );
  const [pinnedSymbolDraft, setPinnedSymbolDraft] = useState<string>(
    portfolio.config.pinnedScalpSymbol || ''
  );
  const [trailingPullbackDraft, setTrailingPullbackDraft] = useState<number>(
    portfolio.config.trailingTakeProfitPullbackPct ?? 0.45
  );
  const [dcaTriggerDraft, setDcaTriggerDraft] = useState<number>(
    portfolio.config.smartDcaTriggerPct ?? 5
  );
  const [dcaMaxAddsDraft, setDcaMaxAddsDraft] = useState<number>(
    portfolio.config.smartDcaMaxAdds ?? 1
  );
  const [minScoreDraft, setMinScoreDraft] = useState<number>(portfolio.config.minEntryScore ?? 64);
  const [maxOpenDraft, setMaxOpenDraft] = useState<number>(portfolio.config.maxOpenPositions ?? 1);
  const [dailyLossDraft, setDailyLossDraft] = useState<number>(
    portfolio.config.dailyLossLimitUsd ?? 50
  );
  const [dailyProfitTargetDraft, setDailyProfitTargetDraft] = useState<number>(
    portfolio.config.dailyProfitTargetUsd ?? 0
  );
  const [maxConsecLossDraft, setMaxConsecLossDraft] = useState<number>(
    portfolio.config.maxConsecutiveLosses ?? 2
  );
  const [stagnantMinsDraft, setStagnantMinsDraft] = useState<number>(
    portfolio.config.stagnantExitMinutes ?? 45
  );
  const [lossCooldownDraft, setLossCooldownDraft] = useState<number>(
    portfolio.config.lossCooldownMinutes ?? 15
  );

  // Boolean drafts inside the popup modal so all switches save consistently on Apply or immediately when clicked
  const [makerEntryChaseDraft, setMakerEntryChaseDraft] = useState<boolean>(
    Boolean(portfolio.config.makerEntryChaseEnabled)
  );
  const [dynamicSizingDraft, setDynamicSizingDraft] = useState<boolean>(
    Boolean(portfolio.config.dynamicSizingEnabled)
  );
  const [prioritizeVerifiedDraft, setPrioritizeVerifiedDraft] = useState<boolean>(
    portfolio.config.prioritizeVerifiedSignals !== false
  );
  const [enforceTargetDraft, setEnforceTargetDraft] = useState<boolean>(
    portfolio.config.enforceTargetProfitForSignals !== false
  );
  const [earlyMomentumDraft, setEarlyMomentumDraft] = useState<boolean>(
    portfolio.config.earlyMomentumEntryEnabled !== false
  );
  const [makerExitDraft, setMakerExitDraft] = useState<boolean>(
    portfolio.config.useMakerLimitExit !== false
  );
  const [trailingTpDraft, setTrailingTpDraft] = useState<boolean>(
    Boolean(portfolio.config.trailingTakeProfitEnabled)
  );
  const [smartDcaEnabledDraft, setSmartDcaEnabledDraft] = useState<boolean>(
    portfolio.config.smartDcaEnabled !== false
  );
  const [orderbookGuardDraft, setOrderbookGuardDraft] = useState<boolean>(
    portfolio.config.preExecOrderbookGuardEnabled !== false
  );
  const [btcGuardDraft, setBtcGuardDraft] = useState<boolean>(
    portfolio.config.respectBtcGuard !== false
  );
  const [rotationDraft, setRotationDraft] = useState<boolean>(
    Boolean(portfolio.config.intelligentRotationEnabled)
  );
  const [targetModeDraft, setTargetModeDraft] = useState<'technical' | 'percentage'>(
    portfolio.config.targetMode ?? (portfolio.config.useAdaptiveTargets === false ? 'percentage' : 'technical')
  );
  const [scalpModeDraft, setScalpModeDraft] = useState<boolean>(
    Boolean(portfolio.config.pinnedScalpEnabled)
  );
  const [trendPullbackDraft, setTrendPullbackDraft] = useState<boolean>(
    Boolean(portfolio.config.trendPullbackScalperEnabled)
  );
  const [trendPullbackTargetDraft, setTrendPullbackTargetDraft] = useState<1 | 2>(
    portfolio.config.trendPullbackTargetPct === 2 ? 2 : 1
  );

  const [saving, setSaving] = useState(false);
  const [openingSymbol, setOpeningSymbol] = useState<string | null>(null);
  const [closingId, setClosingId] = useState<string | null>(null);
  const [scanningNow, setScanningNow] = useState(false);
  const [nowClock, setNowClock] = useState<number>(() => Date.now());
  const [actionBanner, setActionBanner] = useState<{
    tone: 'emerald' | 'rose' | 'amber';
    text: string;
  } | null>(null);

  const [showApiKeys, setShowApiKeys] = useState(false);
  const [settingsTab, setSettingsTab] = useState<SettingsModalTab | null>(null);
  const [confirmReset, setConfirmReset] = useState(false);
  const [resetBalanceDraft, setResetBalanceDraft] = useState<number>(
    portfolio.config.startingBalanceUsd || 70
  );
  const [showAllHistory, setShowAllHistory] = useState(false);
  const [historyFilter, setHistoryFilter] = useState<'all' | 'live' | 'scalping' | 'paper'>('all');
  const [watchlistFilter, setWatchlistFilter] = useState<WatchlistFilter>('all');
  const [inspectionFilter, setInspectionFilter] = useState<InspectionFilter>('all');
  const [inspectionSort, setInspectionSort] = useState<InspectionSort>('importance');

  const [labSymbol, setLabSymbol] = useState('BTCUSDT');
  const [labTimeframe, setLabTimeframe] = useState('all');
  const [labLoading, setLabLoading] = useState(false);
  const [labError, setLabError] = useState('');
  const [labResult, setLabResult] = useState<any>(null);

  useEffect(() => {
    const id = window.setInterval(() => setNowClock(Date.now()), 30_000);
    return () => window.clearInterval(id);
  }, []);

  useEffect(() => {
    setSizeUsdDraft(portfolio.config.positionSizeUsd ?? 100);
    setMaxSingleOrderDraft(portfolio.config.maxSingleOrderUsd ?? 250);
    setTargetPctDraft(portfolio.config.targetProfitPct ?? 2);
    setScalpProfitDraft(portfolio.config.pinnedScalpProfitPct ?? 1.2);
    setPinnedSymbolDraft(portfolio.config.pinnedScalpSymbol || '');
    setTrailingPullbackDraft(portfolio.config.trailingTakeProfitPullbackPct ?? 0.45);
    setDcaTriggerDraft(portfolio.config.smartDcaTriggerPct ?? 5);
    setDcaMaxAddsDraft(portfolio.config.smartDcaMaxAdds ?? 1);
    setMinScoreDraft(portfolio.config.minEntryScore ?? 64);
    setMaxOpenDraft(portfolio.config.maxOpenPositions ?? 1);
    setDailyLossDraft(portfolio.config.dailyLossLimitUsd ?? 50);
    setDailyProfitTargetDraft(portfolio.config.dailyProfitTargetUsd ?? 0);
    setMaxConsecLossDraft(portfolio.config.maxConsecutiveLosses ?? 2);
    setStagnantMinsDraft(portfolio.config.stagnantExitMinutes ?? 45);
    setLossCooldownDraft(portfolio.config.lossCooldownMinutes ?? 15);
    setMakerEntryChaseDraft(Boolean(portfolio.config.makerEntryChaseEnabled));
    setDynamicSizingDraft(Boolean(portfolio.config.dynamicSizingEnabled));
    setPrioritizeVerifiedDraft(portfolio.config.prioritizeVerifiedSignals !== false);
    setEnforceTargetDraft(portfolio.config.enforceTargetProfitForSignals !== false);
    setEarlyMomentumDraft(portfolio.config.earlyMomentumEntryEnabled !== false);
    setMakerExitDraft(portfolio.config.useMakerLimitExit !== false);
    setTrailingTpDraft(Boolean(portfolio.config.trailingTakeProfitEnabled));
    setSmartDcaEnabledDraft(portfolio.config.smartDcaEnabled !== false);
    setOrderbookGuardDraft(portfolio.config.preExecOrderbookGuardEnabled !== false);
    setBtcGuardDraft(portfolio.config.respectBtcGuard !== false);
    setRotationDraft(Boolean(portfolio.config.intelligentRotationEnabled));
    setTargetModeDraft(
      portfolio.config.targetMode ??
        (portfolio.config.useAdaptiveTargets === false ? 'percentage' : 'technical')
    );
    setScalpModeDraft(Boolean(portfolio.config.pinnedScalpEnabled));
    setTrendPullbackDraft(Boolean(portfolio.config.trendPullbackScalperEnabled));
    setTrendPullbackTargetDraft(portfolio.config.trendPullbackTargetPct === 2 ? 2 : 1);
  }, [portfolio.config]);

  const executionMode: PaperExecutionMode =
    portfolio.config.executionMode === 'live_binance' ? 'live_binance' : 'paper';
  const isLiveMode = executionMode === 'live_binance';
  const isScalpMode = Boolean(portfolio.config.pinnedScalpEnabled);
  const useMakerLimitExit = portfolio.config.useMakerLimitExit !== false;
  const smartDcaEnabled = portfolio.config.smartDcaEnabled !== false;
  const respectBtcGuard = portfolio.config.respectBtcGuard !== false;
  const makerEntryChaseEnabled = Boolean(portfolio.config.makerEntryChaseEnabled);
  const dynamicSizingEnabled = Boolean(portfolio.config.dynamicSizingEnabled);
  const prioritizeVerifiedSignals = portfolio.config.prioritizeVerifiedSignals !== false;
  const enforceTargetProfit = portfolio.config.enforceTargetProfitForSignals !== false;
  const earlyMomentumEntry = portfolio.config.earlyMomentumEntryEnabled !== false;
  const currentMode: PaperAutoStrategyMode =
    portfolio.config.autoStrategyMode || autoTradingStatus?.autoStrategyMode || 'smart_confluence';
  const currentMinScore = portfolio.config.minEntryScore ?? autoTradingStatus?.minEntryScore ?? 64;
  const effectiveBtcRegime = btcRegime ?? autoTradingStatus?.btcRegime ?? null;

  const openPositions = useMemo(
    () =>
      portfolio.positions
        .filter((p) => isPaperPositionOpen(p.status))
        .sort((a, b) => b.openedAt - a.openedAt),
    [portfolio.positions]
  );

  const closedPositions = useMemo(
    () =>
      portfolio.positions
        .filter((p) => !isPaperPositionOpen(p.status))
        .sort((a, b) => (b.closedAt || b.updatedAt) - (a.closedAt || a.updatedAt)),
    [portfolio.positions]
  );

  const filteredClosedPositions = useMemo(() => {
    if (historyFilter === 'live') {
      return closedPositions.filter((p) => p.executionMode === 'live_binance');
    }
    if (historyFilter === 'scalping') {
      return closedPositions.filter((p) => {
        const s = (p.stageAtEntry || '').toUpperCase();
        return s.includes('PINNED_SCALP') || s.includes('SCALP');
      });
    }
    if (historyFilter === 'paper') {
      return closedPositions.filter((p) => p.executionMode !== 'live_binance');
    }
    return closedPositions;
  }, [closedPositions, historyFilter]);

  const visibleClosed = showAllHistory
    ? filteredClosedPositions
    : filteredClosedPositions.slice(0, 8);

  const liveScanBySymbol = useMemo(() => {
    const map = new Map<string, UnifiedScanResult>();
    for (const r of scanResults) map.set(r.symbol, r);
    return map;
  }, [scanResults]);

  const queuedOpportunities = useMemo<QueuedAutoOpportunity[]>(() => {
    const baseQueue =
      autoTradingStatus?.queuedOpportunities && autoTradingStatus.queuedOpportunities.length > 0
        ? autoTradingStatus.queuedOpportunities
        : scanResults.length > 0
          ? evaluateQueuedAutoOpportunities({
              results: scanResults,
              config: {
                ...portfolio.config,
                positionSizeUsd: sizeUsdDraft,
                targetProfitPct: targetPctDraft,
                pinnedScalpProfitPct: scalpProfitDraft,
              },
              openSymbols: new Set(openPositions.map((p) => p.symbol)),
              btcRegime: btcRegime ?? null,
              limit: 6,
            })
          : [];

    if (liveScanBySymbol.size === 0) return baseQueue;
    return baseQueue.map((q) => {
      const live = liveScanBySymbol.get(q.symbol);
      if (!live || !Number.isFinite(live.price) || live.price <= 0) return q;
      const livePrice = live.price;
      const distancePct =
        q.entryPrice > 0
          ? Number((((livePrice - q.entryPrice) / q.entryPrice) * 100).toFixed(2))
          : q.distancePct;
      return {
        ...q,
        livePrice,
        distancePct,
      };
    });
  }, [
    autoTradingStatus?.queuedOpportunities,
    scanResults,
    liveScanBySymbol,
    openPositions,
    portfolio.config,
    sizeUsdDraft,
    targetPctDraft,
    scalpProfitDraft,
    btcRegime,
  ]);

  const rankedOpportunities = useMemo<PaperStrategyOpportunity[]>(() => {
    if (autoTradingStatus?.topOpportunities && autoTradingStatus.topOpportunities.length > 0) {
      return autoTradingStatus.topOpportunities;
    }
    if (scanResults.length === 0) return [];
    const openSymbols = new Set(openPositions.map((p) => p.symbol));
    return extractTopStrategyOpportunities(scanResults, {
      mode: currentMode,
      minScore: currentMinScore,
      feePct: portfolio.config.feePct,
      openSymbols,
      btcRegime: btcRegime ?? null,
      respectBtcGuard,
      limit: 6,
    });
  }, [
    autoTradingStatus?.topOpportunities,
    scanResults,
    openPositions,
    currentMode,
    currentMinScore,
    portfolio.config.feePct,
    btcRegime,
    respectBtcGuard,
  ]);

  const oppBySymbol = useMemo(() => {
    const map = new Map<string, PaperStrategyOpportunity>();
    for (const o of rankedOpportunities) map.set(o.symbol, o);
    return map;
  }, [rankedOpportunities]);

  const monitoredWatchlist = useMemo<MonitoredAutoCoin[]>(() => {
    const baseList =
      autoTradingStatus?.monitoredCoins && autoTradingStatus.monitoredCoins.length > 0
        ? autoTradingStatus.monitoredCoins
        : scanResults.length > 0
          ? extractMonitoredAutoWatchlist({
              results: scanResults,
              config: {
                ...portfolio.config,
                minEntryScore: currentMinScore,
                pinnedScalpProfitPct: scalpProfitDraft,
                targetProfitPct: targetPctDraft,
              },
              openSymbols: new Set(openPositions.map((p) => p.symbol)),
              btcRegime: effectiveBtcRegime ?? null,
              limit: 10,
            })
          : [];

    if (liveScanBySymbol.size === 0) return baseList;
    return baseList.map((coin) => {
      const live = liveScanBySymbol.get(coin.symbol);
      if (!live || !Number.isFinite(live.price) || live.price <= 0) return coin;
      return {
        ...coin,
        price: live.price,
        priceChangePercent: Number((live.priceChangePercent ?? coin.priceChangePercent).toFixed(2)),
      };
    });
  }, [
    autoTradingStatus?.monitoredCoins,
    scanResults,
    liveScanBySymbol,
    openPositions,
    portfolio.config,
    currentMinScore,
    scalpProfitDraft,
    targetPctDraft,
    effectiveBtcRegime,
  ]);

  const inspectedCandidates = useMemo<AutoInspectedCoin[]>(() => {
    const useAdaptive =
      !portfolio.config.pinnedScalpEnabled &&
      portfolio.config.targetMode !== 'percentage' &&
      portfolio.config.useAdaptiveTargets !== false;
    const baseList =
      autoTradingStatus?.inspectedCandidates && autoTradingStatus.inspectedCandidates.length > 0
        ? autoTradingStatus.inspectedCandidates
        : scanResults.length > 0
          ? evaluateAutoBotInspectionList({
              results: scanResults,
              config: {
                ...portfolio.config,
                minEntryScore: currentMinScore,
                pinnedScalpProfitPct: scalpProfitDraft,
                targetProfitPct: targetPctDraft,
                earlyMomentumEntryEnabled: earlyMomentumDraft,
                orderSizeUsd: sizeUsdDraft,
                useAdaptiveTargets: useAdaptive,
                targetMode: portfolio.config.targetMode ?? (useAdaptive ? 'technical' : 'percentage'),
              },
              openSymbols: new Set(openPositions.map((p) => p.symbol)),
              btcRegime: btcRegime ?? null,
              limit: 24,
            })
          : [];

    const feeRate = Number.isFinite(portfolio.config.feePct) ? Math.max(0, Number(portfolio.config.feePct)) : 0.1;
    const roundTripFee = feeRate * 2;
    const hydrated = baseList.slice(0, 24).map((item) => {
      const live = liveScanBySymbol.get(item.symbol);
      const isFamous = Boolean(item.isFamousScalpPair || isFamousVolatileScalpPair(item.symbol));
      const livePrice = live && Number.isFinite(live.price) && live.price > 0 ? live.price : item.livePrice;
      const distancePct =
        item.entryAnchorPrice > 0
          ? Number((((livePrice - item.entryAnchorPrice) / item.entryAnchorPrice) * 100).toFixed(2))
          : item.distancePct;
      const netProfitPct = item.expectedNetProfitPct ?? item.targetProfitPct;
      const grossPct = netProfitPct + roundTripFee;
      const autoExitTargetPrice =
        item.autoExitTargetPrice && item.autoExitTargetPrice > 0 && livePrice === item.livePrice
          ? item.autoExitTargetPrice
          : Number((livePrice * (1 + grossPct / 100)).toFixed(8));
      return {
        ...item,
        isFamousScalpPair: isFamous,
        livePrice,
        distancePct,
        autoExitTargetPrice,
      };
    });
    return hydrated;
  }, [
    autoTradingStatus?.inspectedCandidates,
    scanResults,
    liveScanBySymbol,
    openPositions,
    portfolio.config,
    currentMinScore,
    scalpProfitDraft,
    targetPctDraft,
    sizeUsdDraft,
    earlyMomentumDraft,
    btcRegime,
  ]);

  const inspectionCounts = useMemo(
    () => ({
      all: inspectedCandidates.length,
      elite: inspectedCandidates.filter(
        (c) => c.importanceTier === 'elite' || c.importanceTier === 'high' || (c.importanceScore ?? c.score) >= 70
      ).length,
      ready: inspectedCandidates.filter(
        (c) => c.verdict === 'enter_now' || c.verdict === 'momentum_pre_entry'
      ).length,
      waiting: inspectedCandidates.filter(
        (c) => c.verdict === 'waiting_pullback' || c.verdict === 'waiting_flow'
      ).length,
      famous: inspectedCandidates.filter((c) => Boolean(c.isFamousScalpPair)).length,
    }),
    [inspectedCandidates]
  );

  const filteredInspected = useMemo(() => {
    const filtered =
      inspectionFilter === 'elite'
        ? inspectedCandidates.filter(
            (c) =>
              c.importanceTier === 'elite' ||
              c.importanceTier === 'high' ||
              (c.importanceScore ?? c.score) >= 70
          )
        : inspectionFilter === 'ready'
          ? inspectedCandidates.filter(
              (c) => c.verdict === 'enter_now' || c.verdict === 'momentum_pre_entry'
            )
          : inspectionFilter === 'waiting'
            ? inspectedCandidates.filter(
                (c) => c.verdict === 'waiting_pullback' || c.verdict === 'waiting_flow'
              )
            : inspectionFilter === 'famous'
              ? inspectedCandidates.filter((c) => Boolean(c.isFamousScalpPair))
              : inspectedCandidates;

    const readinessRank = (v: AutoInspectedCoin['verdict']) =>
      v === 'enter_now'
        ? 0
        : v === 'momentum_pre_entry'
          ? 1
          : v === 'waiting_flow'
            ? 2
            : v === 'waiting_pullback'
              ? 3
              : 4;

    return [...filtered].sort((a, b) => {
      if (inspectionSort === 'profit') {
        const pa = a.expectedNetProfitPct ?? a.targetProfitPct;
        const pb = b.expectedNetProfitPct ?? b.targetProfitPct;
        if (pb !== pa) return pb - pa;
        return b.projectedMovePct - a.projectedMovePct;
      }
      if (inspectionSort === 'strength') {
        const sa = a.alignedStrategiesCount ?? 0;
        const sb = b.alignedStrategiesCount ?? 0;
        if (sb !== sa) return sb - sa;
        return b.score - a.score;
      }
      if (inspectionSort === 'entry_readiness') {
        const ra = readinessRank(a.verdict);
        const rb = readinessRank(b.verdict);
        if (ra !== rb) return ra - rb;
        return (b.importanceScore ?? b.score) - (a.importanceScore ?? a.score);
      }
      // Default: 'importance' (Importance Score + Readiness tiebreak + Strength)
      const ia = a.importanceScore ?? a.score;
      const ib = b.importanceScore ?? b.score;
      if (ib !== ia) return ib - ia;
      const ra = readinessRank(a.verdict);
      const rb = readinessRank(b.verdict);
      if (ra !== rb) return ra - rb;
      return b.score - a.score;
    });
  }, [inspectedCandidates, inspectionFilter, inspectionSort]);

  const filteredWatchlist = useMemo(() => {
    if (watchlistFilter === 'ready') {
      return monitoredWatchlist.filter((c) => c.state === 'ready');
    }
    if (watchlistFilter === 'waiting') {
      return monitoredWatchlist.filter((c) => c.state === 'waiting_pullback');
    }
    if (watchlistFilter === 'blocked') {
      return monitoredWatchlist.filter(
        (c) =>
          c.state === 'btc_guard' ||
          c.state === 'orderflow_guard' ||
          c.state === 'below_score'
      );
    }
    return monitoredWatchlist;
  }, [monitoredWatchlist, watchlistFilter]);

  const watchlistCounts = useMemo(
    () => ({
      all: monitoredWatchlist.length,
      ready: monitoredWatchlist.filter((c) => c.state === 'ready').length,
      waiting: monitoredWatchlist.filter((c) => c.state === 'waiting_pullback').length,
      blocked: monitoredWatchlist.filter(
        (c) =>
          c.state === 'btc_guard' ||
          c.state === 'orderflow_guard' ||
          c.state === 'below_score'
      ).length,
    }),
    [monitoredWatchlist]
  );

  const strategyEngines = useMemo(() => {
    const confluenceCount = scanResults.filter((r) => (r.ignition?.alignedStrategiesCount ?? 0) >= 3).length;
    const preExpCount = scanResults.filter((r) => (r.preExplosion?.preExplosionScore ?? 0) >= 65).length;
    const breakoutCount = scanResults.filter((r) => r.breakout.score >= 68).length;
    const momentumCount = scanResults.filter((r) => r.momentum.score >= 68).length;
    const scalpExpCount = scanResults.filter((r) => (r.scalpingExplosion?.score ?? 0) >= 65).length;
    const earlyCount = scanResults.filter((r) => r.earlyDetection.score >= 68).length;

    return [
      { id: 'conf', label: isAr ? 'إجماع' : 'Confluence', count: confluenceCount, icon: Crown, cls: 'text-amber-300' },
      { id: 'pre', label: isAr ? 'انفجار مبكر' : 'Pre-Breakout', count: preExpCount, icon: Rocket, cls: 'text-emerald-300' },
      { id: 'brk', label: isAr ? 'اختراقات' : 'Breakout', count: breakoutCount, icon: Flame, cls: 'text-sky-300' },
      { id: 'mom', label: isAr ? 'زخم سيولة' : 'Momentum', count: momentumCount, icon: TrendingUp, cls: 'text-emerald-400' },
      { id: 'scl', label: isAr ? 'اسكالبينغ' : 'Scalp', count: scalpExpCount, icon: Zap, cls: 'text-[#F0B90B]' },
      { id: 'ear', label: isAr ? 'تجميع' : 'Early', count: earlyCount, icon: Eye, cls: 'text-cyan-300' },
    ];
  }, [scanResults, isAr]);

  const scannedMarketCount = Math.max(autoTradingStatus?.scannedResults ?? 0, scanResults.length);
  const isBtcAltBlocked = Boolean(
    autoTradingStatus?.btcAltBlocked ??
      (respectBtcGuard &&
        effectiveBtcRegime &&
        (effectiveBtcRegime.blockNewAltcoinAlerts || effectiveBtcRegime.regime === 'risk_off'))
  );
  const btcBlockedAltCount =
    autoTradingStatus?.btcBlockedCount ??
    monitoredWatchlist.filter((c) => c.state === 'btc_guard').length;

  const guardStatus = autoTradingStatus?.protectionGuard ?? null;
  const dailyLossLimitUsd =
    guardStatus?.dailyLossLimitUsd ??
    autoTradingStatus?.dailyLossLimitUsd ??
    portfolio.config.dailyLossLimitUsd ??
    50;
  const dailyLossUsd =
    guardStatus?.dailyLossUsd ??
    (typeof autoTradingStatus?.dailyLossUsd === 'number' ? autoTradingStatus.dailyLossUsd : 0);
  const dailyProfitTargetUsd =
    guardStatus?.dailyProfitTargetUsd ??
    autoTradingStatus?.dailyProfitTargetUsd ??
    portfolio.config.dailyProfitTargetUsd ??
    0;
  const dailyNetProfitUsd = guardStatus?.dailyNetProfitUsd ?? 0;
  const consecutiveLosses = guardStatus?.consecutiveLosses ?? 0;
  const maxConsecutiveLosses =
    guardStatus?.maxConsecutiveLosses ??
    portfolio.config.maxConsecutiveLosses ??
    2;

  const adaptiveSizing = useMemo(
    () =>
      resolveAdaptiveOrderSizeForBalance({
        configuredOrderUsd: sizeUsdDraft,
        maxSingleOrderUsd: maxSingleOrderDraft,
        availableBalanceUsd: isLiveMode
          ? binanceSpotStatus?.usdtFreeBalance ?? null
          : portfolio.cashBalanceUsd,
      }),
    [
      sizeUsdDraft,
      maxSingleOrderDraft,
      isLiveMode,
      binanceSpotStatus?.usdtFreeBalance,
      portfolio.cashBalanceUsd,
    ]
  );

  const balanceGate = useMemo(
    () =>
      validateAutoTradingBalanceGate({
        executionMode,
        positionSizeUsd: adaptiveSizing.effectiveOrderUsd,
        maxSingleOrderUsd: maxSingleOrderDraft,
        paperCashBalanceUsd: portfolio.cashBalanceUsd,
        binanceConfigured: binanceSpotStatus?.configured,
        binanceCanTrade: binanceSpotStatus?.canTrade,
        binanceUsdtFreeBalance: binanceSpotStatus?.usdtFreeBalance ?? null,
      }),
    [
      executionMode,
      adaptiveSizing.effectiveOrderUsd,
      maxSingleOrderDraft,
      portfolio.cashBalanceUsd,
      binanceSpotStatus,
    ]
  );

  const activeMarginPct = isScalpMode
    ? portfolio.config.pinnedScalpProfitPct ?? 1.2
    : portfolio.config.targetProfitPct ?? 2;
  const configuredSizeUsd = portfolio.config.positionSizeUsd ?? 100;
  const feePct = Number.isFinite(portfolio.config.feePct) ? portfolio.config.feePct : 0.1;
  const roundTripFeePct = Number((feePct * 2).toFixed(2));
  const activeEstimatedNetUsd = Number(
    ((configuredSizeUsd * Math.max(0.1, activeMarginPct)) / 100).toFixed(2)
  );
  const liveBtcPrice = liveScanBySymbol.get('BTCUSDT')?.price ?? btcRegime?.btcPrice ?? 0;
  const verifiedSignalsCount = autoTradingStatus?.verifiedSignalsCount ?? 0;

  const applyConfigPatch = async (
    patch: Partial<PaperPortfolioConfig>,
    successMsg?: string
  ) => {
    setSaving(true);
    setActionBanner(null);
    try {
      const res = await onUpdateConfig(patch);
      if (res && res.ok === false) {
        setActionBanner({
          tone: 'rose',
          text: res.error || (isAr ? 'تعذر حفظ الإعدادات' : 'Failed to update configuration'),
        });
        return false;
      } else if (successMsg) {
        setActionBanner({ tone: 'emerald', text: successMsg });
      }
      return true;
    } finally {
      setSaving(false);
    }
  };

  const handleToggleAutoRun = async () => {
    const nextEnabled = !portfolio.config.autoTradingEnabled;
    await applyConfigPatch(
      { autoTradingEnabled: nextEnabled },
      nextEnabled
        ? isAr
          ? 'تم تشغيل التداول الفوري الآلي — يختار البوت أقوى العملات ويدخل ويخرج عند الربح آلياً.'
          : 'Autonomous Spot Trading is now active.'
        : isAr
          ? 'تم إيقاف التشغيل الآلي — تظل الصفقات المفتوحة تحت المراقبة والبيع الآلي عند الهدف.'
          : 'Auto-trading paused. Open positions remain monitored for profit exit.'
    );
  };

  const isFullAutoSpotConfigured = Boolean(
    portfolio.config.autoTradingEnabled &&
      portfolio.config.pinnedScalpEnabled &&
      portfolio.config.pinnedScalpAutoRotate !== false &&
      !portfolio.config.pinnedScalpSymbol &&
      portfolio.config.useMakerLimitExit !== false &&
      portfolio.config.trailingTakeProfitEnabled &&
      !portfolio.config.stopLossEnabled
  );

  const handleActivateFullAutoSpot = async () => {
    await applyConfigPatch(
      {
        autoTradingEnabled: true,
        pinnedScalpEnabled: true,
        pinnedScalpAutoRotate: true,
        pinnedScalpSymbol: '',
        autoStrategyMode: 'scalping_strict',
        prioritizeVerifiedSignals: true,
        earlyMomentumEntryEnabled: true,
        enforceTargetProfitForSignals: true,
        makerEntryChaseEnabled: true,
        useMakerLimitExit: true,
        trailingTakeProfitEnabled: true,
        trailingTakeProfitPullbackPct: portfolio.config.trailingTakeProfitPullbackPct ?? 0.45,
        stopLossEnabled: false,
        trailingStopEnabled: false,
        intelligentRotationEnabled: true,
      },
      isAr
        ? 'تم تفعيل الوضع الفوري الآلي الكامل: اختيار ذاتي لأقوى العملات + دخول قنص + بيع آلي بالربح وتدوير تلقائي.'
        : 'Full Autonomous Spot activated: self-selection, sniper entry, automatic profit exit & rotation.'
    );
  };

  const handleSaveAllModalSettings = async () => {
    const cleanSymbol = pinnedSymbolDraft ? normalizeUsdtSymbol(pinnedSymbolDraft) : '';
    const patch: Partial<PaperPortfolioConfig> = {
      pinnedScalpEnabled: scalpModeDraft,
      autoStrategyMode: scalpModeDraft ? 'scalping_strict' : 'smart_confluence',
      pinnedScalpAutoRotate: !cleanSymbol,
      pinnedScalpSymbol: cleanSymbol,
      positionSizeUsd: Math.max(10, Math.min(100000, Number(sizeUsdDraft) || 69)),
      maxSingleOrderUsd: Math.max(10, Math.min(5000, Number(maxSingleOrderDraft) || 250)),
      targetProfitPct: Math.max(0.5, Math.min(20, Number(targetPctDraft) || 2)),
      pinnedScalpProfitPct: Math.max(0.35, Math.min(20, Number(scalpProfitDraft) || 1.6)),
      targetMode: targetModeDraft,
      useAdaptiveTargets: targetModeDraft === 'technical',
      minEntryScore: Math.max(55, Math.min(95, Math.round(Number(minScoreDraft) || 64))),
      maxOpenPositions: Math.max(1, Math.min(10, Math.round(Number(maxOpenDraft) || 1))),
      dailyLossLimitUsd: Math.max(5, Math.min(5000, Number(dailyLossDraft) || 50)),
      dailyProfitTargetUsd: Math.max(0, Math.min(50000, Number(dailyProfitTargetDraft) || 0)),
      maxConsecutiveLosses: Math.max(0, Math.min(10, Math.round(Number(maxConsecLossDraft) || 0))),
      stagnantExitMinutes: Math.max(0, Math.min(720, Math.round(Number(stagnantMinsDraft) || 0))),
      lossCooldownMinutes: Math.max(0, Math.min(120, Math.round(Number(lossCooldownDraft) || 15))),
      makerEntryChaseEnabled: makerEntryChaseDraft,
      dynamicSizingEnabled: dynamicSizingDraft,
      prioritizeVerifiedSignals: prioritizeVerifiedDraft,
      enforceTargetProfitForSignals: enforceTargetDraft,
      earlyMomentumEntryEnabled: earlyMomentumDraft,
      useMakerLimitExit: makerExitDraft,
      trailingTakeProfitEnabled: trailingTpDraft,
      trailingTakeProfitPullbackPct: Math.max(0.15, Math.min(5, Number(trailingPullbackDraft) || 0.45)),
      smartDcaEnabled: smartDcaEnabledDraft,
      smartDcaTriggerPct: Math.max(2, Math.min(25, Number(dcaTriggerDraft) || 5)),
      smartDcaMaxAdds: Math.max(0, Math.min(3, Math.round(Number(dcaMaxAddsDraft) || 0))),
      stopLossEnabled: false,
      trailingStopEnabled: false,
      preExecOrderbookGuardEnabled: orderbookGuardDraft,
      respectBtcGuard: btcGuardDraft,
      intelligentRotationEnabled: rotationDraft,
      trendPullbackScalperEnabled: trendPullbackDraft,
      trendPullbackTargetPct: trendPullbackTargetDraft,
      ...(trendPullbackDraft ? { smartDcaEnabled: false, maxOpenPositions: 1 } : {}),
    };

    const ok = await applyConfigPatch(
      patch,
      isAr ? 'تم حفظ وتطبيق كافة إعدادات التداول الحي والحماية بنجاح.' : 'All live trading settings saved & applied.'
    );
    if (ok) {
      setSettingsTab(null);
    }
  };

  const handleApplyRecommendedGoldenPreset = async () => {
    const availBal = isLiveMode
      ? binanceSpotStatus?.usdtFreeBalance ?? null
      : portfolio.cashBalanceUsd;
    const presetOrderSize =
      availBal !== null && availBal >= 12 && availBal < 85
        ? Number(Math.max(10, Math.floor((availBal - 0.5) * 100) / 100).toFixed(2))
        : 69;

    await applyConfigPatch(
      {
        pinnedScalpEnabled: true,
        pinnedScalpAutoRotate: true,
        autoStrategyMode: 'scalping_strict',
        positionSizeUsd: presetOrderSize,
        minEntryScore: 63,
        pinnedScalpProfitPct: 1.6,
        targetProfitPct: 1.8,
        targetMode: 'percentage',
        useAdaptiveTargets: false,
        enforceTargetProfitForSignals: true,
        prioritizeVerifiedSignals: true,
        earlyMomentumEntryEnabled: true,
        makerEntryChaseEnabled: true,
        useMakerLimitExit: true,
        trailingTakeProfitEnabled: true,
        trailingTakeProfitPullbackPct: 0.45,
        stopLossEnabled: false,
        trailingStopEnabled: false,
        smartDcaEnabled: true,
        smartDcaTriggerPct: 5,
        smartDcaMaxAdds: 1,
      },
      isAr
        ? `تم تطبيق إعداد السكالبينغ النشط ($${presetOrderSize} · عتبة 63 · هدف +1.6% · تتبع القمة 0.45% · بدون وقف خسارة).`
        : `Active Scalping Preset applied ($${presetOrderSize}, min score 63, +1.6% TP, 0.45% trail, Spot Hold).`
    );
  };

  const applyPresetToModalDrafts = (preset: 'conservative' | 'balanced_scalp' | 'explosion') => {
    if (preset === 'conservative') {
      setScalpModeDraft(false);
      setMinScoreDraft(72);
      setTargetPctDraft(1.5);
      setTargetModeDraft('percentage');
      setEnforceTargetDraft(true);
      setPrioritizeVerifiedDraft(true);
      setEarlyMomentumDraft(false);
      setMakerEntryChaseDraft(true);
      setMakerExitDraft(true);
      setDynamicSizingDraft(false);
      setSmartDcaEnabledDraft(true);
      setMaxConsecLossDraft(2);
      setDailyProfitTargetDraft(25);
      setStagnantMinsDraft(60);
    } else if (preset === 'balanced_scalp') {
      setScalpModeDraft(true);
      setSizeUsdDraft(69);
      setMinScoreDraft(63);
      setScalpProfitDraft(1.6);
      setTargetModeDraft('percentage');
      setEnforceTargetDraft(true);
      setPrioritizeVerifiedDraft(true);
      setEarlyMomentumDraft(true);
      setTrailingTpDraft(true);
      setTrailingPullbackDraft(0.45);
      setMakerEntryChaseDraft(true);
      setMakerExitDraft(true);
      setDynamicSizingDraft(true);
      setSmartDcaEnabledDraft(true);
      setDcaTriggerDraft(4.5);
      setStagnantMinsDraft(35);
      setMaxConsecLossDraft(2);
    } else {
      setScalpModeDraft(false);
      setMinScoreDraft(66);
      setTargetPctDraft(2.5);
      setTargetModeDraft('percentage');
      setEnforceTargetDraft(true);
      setPrioritizeVerifiedDraft(true);
      setEarlyMomentumDraft(true);
      setTrailingTpDraft(true);
      setTrailingPullbackDraft(0.45);
      setDynamicSizingDraft(true);
      setSmartDcaEnabledDraft(true);
      setRotationDraft(true);
      setStagnantMinsDraft(45);
    }
  };

  const handleManualOpenCandidate = async (q: QueuedAutoOpportunity) => {
    if (!onOpenOpportunity) return;
    setOpeningSymbol(q.symbol);
    setActionBanner(null);
    try {
      const existingOpp = oppBySymbol.get(q.symbol);
      const fallbackOpp: PaperStrategyOpportunity = existingOpp
        ? {
            ...existingOpp,
            signalOrigin: q.signalOrigin ?? existingOpp.signalOrigin,
          }
        : {
            symbol: q.symbol,
            baseAsset: q.baseAsset,
            timeframe: q.timeframe,
            strategyKey: 'smart_confluence',
            strategyLabelAr: q.strategyLabelAr,
            strategyLabelEn: q.strategyLabelEn,
            score: q.compositeScore,
            compositeScore: q.compositeScore,
            reliabilityScore: q.compositeScore,
            alignedStrategiesCount: Math.max(2, q.pillarsPassed),
            totalStrategies: q.pillarsTotal || 6,
            price: q.livePrice,
            priceChangePercent: 0,
            quoteVolume: 0,
            volumeSurgeRatio: 1.5,
            takerBuyPct: 56,
            rsi: 55,
            entryPrice: q.livePrice,
            stopLoss: 0,
            tp1: q.targetExitPrice,
            tp2: Number((q.targetExitPrice * 1.012).toFixed(8)),
            tp3: Number((q.targetExitPrice * 1.024).toFixed(8)),
            expectedTp1Pct: q.expectedGrossPct,
            expectedTp3Pct: q.expectedGrossPct * 2,
            netExpectedTp1Pct: q.expectedNetPct,
            estimatedRoundTripCostPct: roundTripFeePct,
            riskPct: 0,
            riskRewardRatio: 2,
            reasonAr: q.blockerAr,
            reasonEn: q.blockerEn,
            spotOnly: true,
            eligibleForAuto: true,
            eligibilityReasonAr: q.blockerAr,
            eligibilityReasonEn: q.blockerEn,
            eligibilityState: 'ready',
            signalOrigin: q.signalOrigin,
          };
      const res = await onOpenOpportunity(fallbackOpp);
      if (res && !res.ok) {
        setActionBanner({
          tone: 'rose',
          text: res.error || (isAr ? `تعذر تنفيذ شراء ${q.symbol}` : `Failed to enter ${q.symbol}`),
        });
      } else {
        setActionBanner({
          tone: 'emerald',
          text: isAr
            ? `تم دخول صفقة ${q.symbol} بنجاح — تم تطبيق نسبة الربح المحددة (+${q.expectedNetPct.toFixed(2)}%).`
            : `Entered ${q.symbol} Spot position at configured target (+${q.expectedNetPct.toFixed(2)}%).`,
        });
      }
    } finally {
      setOpeningSymbol(null);
    }
  };

  const handleCloseTrade = async (id: string, symbol: string) => {
    setClosingId(id);
    setActionBanner(null);
    try {
      const res = await onClosePosition(id);
      if (res && res.ok === false) {
        setActionBanner({
          tone: 'rose',
          text: res.error || (isAr ? `تعذر إغلاق ${symbol}` : `Failed to close ${symbol}`),
        });
      } else {
        setActionBanner({
          tone: 'emerald',
          text: isAr ? `تم إغلاق صفقة ${symbol} وتسوية الرصيد فوراً.` : `Closed ${symbol} cleanly.`,
        });
      }
    } finally {
      setClosingId(null);
    }
  };

  const handleScanRefresh = async () => {
    if (!onTriggerScan) return;
    setScanningNow(true);
    try {
      await onTriggerScan();
    } finally {
      setScanningNow(false);
    }
  };

  const runStrategyLab = async () => {
    setLabLoading(true);
    setLabError('');
    try {
      const data = await safeFetchJson<any>('/api/admin/strategy-lab/run', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          symbol: normalizeUsdtSymbol(labSymbol) || 'BTCUSDT',
          lookbackCandles: 360,
          startingCapitalUsd: 1000,
          feePct: portfolio.config.feePct ?? 0.1,
          slippagePct: 0.05,
        }),
      });
      if (!data.ok) {
        setLabError(data.error || (isAr ? 'فشل الاختبار' : 'Backtest failed'));
      } else {
        setLabResult(data);
      }
    } catch (err) {
      setLabError(err instanceof Error ? err.message : 'Backtest error');
    } finally {
      setLabLoading(false);
    }
  };

  const dailyTargetProgressPct =
    dailyProfitTargetUsd > 0
      ? Math.max(0, Math.min(100, Math.round((Math.max(0, dailyNetProfitUsd) / dailyProfitTargetUsd) * 100)))
      : 0;

  return (
    <div
      dir={isAr ? 'rtl' : 'ltr'}
      className="max-w-[1560px] mx-auto px-3 sm:px-5 py-4 space-y-5 text-slate-100"
    >
      {/* 1. COMPACT EXECUTIVE COMMAND HEADER */}
      <header className="rounded-2xl border border-[#1E314F] bg-gradient-to-b from-[#0E1A30] to-[#08101E] shadow-xl shadow-black/30 overflow-hidden">
        <div
          className={`h-[2px] w-full ${
            isLiveMode
              ? 'bg-gradient-to-r from-[#F0B90B] via-amber-400 to-emerald-400'
              : 'bg-gradient-to-r from-emerald-400 via-sky-400 to-[#F0B90B]'
          }`}
        />

        <div className="px-4 sm:px-6 py-3.5 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3.5 min-w-0">
            <div className="w-11 h-11 rounded-2xl bg-gradient-to-br from-emerald-500/25 to-sky-500/10 border border-emerald-400/40 flex items-center justify-center shrink-0">
              <Cpu className="w-5 h-5 text-emerald-300" />
            </div>
            <div className="min-w-0 space-y-0.5">
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-base sm:text-lg font-bold tracking-tight text-white">
                  {isAr ? 'التداول الفوري الآلي (Auto Spot)' : 'Autonomous Spot Trading'}
                </h1>
                <span className="text-xs text-slate-600" aria-hidden="true">·</span>
                <span className={`text-xs font-semibold ${isLiveMode ? 'text-[#F0B90B]' : 'text-sky-300'}`}>
                  {isLiveMode
                    ? isAr
                      ? 'Binance Spot الحقيقي'
                      : 'Binance Live Spot'
                    : isAr
                      ? 'محاكاة Paper ذكية'
                      : 'Paper Smart Sim'}
                </span>
                <span className="text-xs text-slate-600" aria-hidden="true">·</span>
                <span className="text-[11px] font-medium text-emerald-300">
                  {portfolio.config.pinnedScalpAutoRotate !== false && !portfolio.config.pinnedScalpSymbol
                    ? isAr
                      ? 'اختيار ذاتي وتدوير تلقائي'
                      : 'Self-Select & Auto-Rotate'
                    : isAr
                      ? 'مراقبة فورية'
                      : 'Live Spot'}
                </span>
              </div>
              <p className="text-xs text-slate-400 truncate">
                {isAr
                  ? 'يختار العملة الأقوى أهميةً وربحاً تلقائياً، ينفذ الدخول الآلي، ويغلق بالربح (Limit TP + تتبع القمة) مع الانتقال للفرصة التالية.'
                  : 'Autonomously ranks coins by importance & profit, enters on clean liquidity, and exits automatically at profit.'}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {/* Execution Mode Switch */}
            <div className="flex items-center gap-1 p-1 rounded-xl border border-[#1E314F] bg-[#060C18]">
              <button
                type="button"
                disabled={saving}
                onClick={() =>
                  applyConfigPatch(
                    { executionMode: 'paper' },
                    isAr ? 'تم التحويل إلى المحفظة الافتراضية (Paper).' : 'Switched to Paper simulator.'
                  )
                }
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                  !isLiveMode
                    ? 'bg-[#172844] text-white border border-sky-400/35'
                    : 'text-slate-400 hover:text-white border border-transparent'
                }`}
              >
                {isAr ? 'محاكاة Paper' : 'Paper'}
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={() =>
                  applyConfigPatch(
                    { executionMode: 'live_binance' },
                    isAr ? 'تم تفعيل وضع Binance الحقيقي Spot.' : 'Live Binance Spot enabled.'
                  )
                }
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                  isLiveMode
                    ? 'bg-[#F0B90B] text-[#09101E]'
                    : 'text-slate-400 hover:text-amber-300 border border-transparent'
                }`}
              >
                {isAr ? 'تداول حقيقي Binance' : 'Binance Live'}
              </button>
            </div>

            {!isFullAutoSpotConfigured && (
              <button
                type="button"
                disabled={saving}
                onClick={handleActivateFullAutoSpot}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-emerald-400/45 bg-emerald-500/15 hover:bg-emerald-500/25 text-xs font-bold text-emerald-300 transition-colors whitespace-nowrap shrink-0"
              >
                <Bot className="w-3.5 h-3.5" />
                <span>{isAr ? 'تشغيل تلقائي ذكي كامل' : 'Enable Full Auto Spot'}</span>
              </button>
            )}

            {/* Start / Pause Bot CTA right in header bar */}
            <button
              type="button"
              disabled={saving}
              onClick={handleToggleAutoRun}
              className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-bold transition-colors whitespace-nowrap shrink-0 shadow-md ${
                portfolio.config.autoTradingEnabled
                  ? 'bg-rose-500 hover:bg-rose-600 text-white'
                  : 'bg-emerald-500 hover:bg-emerald-400 text-[#04140E]'
              }`}
            >
              {portfolio.config.autoTradingEnabled ? (
                <>
                  <Square className="w-3.5 h-3.5 fill-current" />
                  <span>{isAr ? 'إيقاف البوت' : 'Stop Bot'}</span>
                </>
              ) : (
                <>
                  <Play className="w-3.5 h-3.5 fill-current" />
                  <span>{isAr ? 'تشغيل البوت' : 'Start Bot'}</span>
                </>
              )}
            </button>

            <button
              type="button"
              onClick={() => setSettingsTab('basic')}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-sky-400/45 bg-sky-500/15 text-xs font-bold text-sky-200 hover:bg-sky-500/25 transition-colors whitespace-nowrap"
            >
              <SlidersHorizontal className="w-3.5 h-3.5 text-sky-300" />
              <span>{isAr ? 'إعدادات التداول والإضافات' : 'Settings & Add-ons'}</span>
            </button>

            <button
              type="button"
              onClick={() => setShowApiKeys((v) => !v)}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-[#223759] bg-[#0A1527] text-xs font-medium text-slate-200 hover:border-amber-400/50 transition-colors whitespace-nowrap"
            >
              <KeyRound className="w-3.5 h-3.5 text-[#F0B90B]" />
              <span>{isAr ? 'المفاتيح' : 'Keys'}</span>
            </button>

            {onTriggerScan && (
              <button
                type="button"
                disabled={scanningNow}
                onClick={handleScanRefresh}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-[#223759] bg-[#0A1527] text-xs font-medium text-slate-200 hover:border-emerald-400/50 transition-colors whitespace-nowrap disabled:opacity-60"
              >
                <RefreshCw className={`w-3.5 h-3.5 text-emerald-400 ${scanningNow ? 'animate-spin' : ''}`} />
                <span>{isAr ? 'فحص السوق' : 'Scan'}</span>
              </button>
            )}

            {onGoToRadar && (
              <button
                type="button"
                onClick={onGoToRadar}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-[#223759] bg-[#0A1527] text-xs font-medium text-slate-200 hover:border-sky-400/50 transition-colors whitespace-nowrap"
              >
                <Radar className="w-3.5 h-3.5 text-sky-400" />
                <span>{isAr ? 'الرادار' : 'Radar'}</span>
              </button>
            )}
          </div>
        </div>

        {/* Inline Binance API Key Manager */}
        <ApiKeyManager
          isOpen={showApiKeys}
          onClose={() => setShowApiKeys(false)}
          lang={lang}
          binanceSpotStatus={binanceSpotStatus ?? null}
          onRefreshBinanceStatus={async (force?: boolean) => {
            if (onRefreshBinanceStatus) await onRefreshBinanceStatus(force);
          }}
        />

        {/* Balance Gate Warning if needed */}
        {isLiveMode && !balanceGate.ok && (
          <div className="px-5 py-2.5 bg-amber-950/35 border-t border-amber-500/25 flex flex-wrap items-center justify-between gap-3 text-xs text-amber-200">
            <div className="flex items-center gap-2">
              <ShieldAlert className="w-4 h-4 text-amber-400 shrink-0" />
              <span>{isAr ? balanceGate.reasonAr : balanceGate.reasonEn}</span>
            </div>
            {!binanceSpotStatus?.configured && (
              <button
                type="button"
                onClick={() => setShowApiKeys(true)}
                className="px-3.5 py-1 rounded-lg bg-amber-400 text-[#09101E] font-bold whitespace-nowrap"
              >
                {isAr ? 'ربط مفتاح Binance الآن' : 'Connect Binance API'}
              </button>
            )}
          </div>
        )}

        {/* Active Capital Guard Lock Banner (Daily Profit Goal or Consecutive Losses) */}
        {guardStatus && !guardStatus.allowed && (
          <div
            className={`px-5 py-2.5 border-t flex flex-wrap items-center justify-between gap-3 text-xs font-medium ${
              guardStatus.blockReason === 'daily_profit_locked'
                ? 'bg-emerald-950/35 border-emerald-500/30 text-emerald-200'
                : 'bg-rose-950/35 border-rose-500/30 text-rose-200'
            }`}
          >
            <div className="flex items-center gap-2">
              <ShieldCheck className="w-4 h-4 shrink-0" />
              <span>{isAr ? guardStatus.reasonAr : guardStatus.reasonEn}</span>
            </div>
            <button
              type="button"
              onClick={() => setSettingsTab('risk')}
              className="underline text-xs font-semibold hover:text-white"
            >
              {isAr ? 'تعديل درع الحماية' : 'Adjust Shields'}
            </button>
          </div>
        )}

        {/* Action Feedback Banner */}
        {actionBanner && (
          <div
            role="status"
            className={`px-5 py-2.5 border-t text-xs font-medium flex items-center justify-between gap-3 ${
              actionBanner.tone === 'emerald'
                ? 'bg-emerald-950/35 border-emerald-500/25 text-emerald-200'
                : actionBanner.tone === 'rose'
                  ? 'bg-rose-950/35 border-rose-500/25 text-rose-200'
                  : 'bg-amber-950/35 border-amber-500/25 text-amber-200'
            }`}
          >
            <span>{actionBanner.text}</span>
            <button
              type="button"
              onClick={() => setActionBanner(null)}
              className="text-slate-400 hover:text-white text-xs"
            >
              ✕
            </button>
          </div>
        )}
      </header>

      {/* 2. COMPACT PORTFOLIO BAR + ENLARGED LIVE PNL CIRCLE HERO */}
      {(() => {
        const liveOpenFloatingUsd = Number(
          openPositions
            .reduce((acc, pos) => {
              const liveScan = liveScanBySymbol.get(pos.symbol);
              const px =
                liveScan && Number.isFinite(liveScan.price) && liveScan.price > 0
                  ? liveScan.price
                  : pos.currentPrice;
              const gross = (px - pos.entryPrice) * pos.remainingQty;
              return acc + pos.realizedPnlUsd + gross - pos.feesPaidUsd * 2;
            }, 0)
            .toFixed(2)
        );
        const openExposureNow = openPositions.reduce(
          (acc, pos) => acc + (pos.initialNotionalUsd || 0),
          0
        );
        const liveCircleUsd =
          openPositions.length > 0
            ? liveOpenFloatingUsd
            : dailyNetProfitUsd !== 0
              ? dailyNetProfitUsd
              : stats.totalPnlUsd;
        const denominatorBase =
          openExposureNow > 0 ? openExposureNow : Math.max(10, configuredSizeUsd);
        const liveCirclePct =
          openPositions.length > 0
            ? Number(((liveOpenFloatingUsd / denominatorBase) * 100).toFixed(2))
            : dailyNetProfitUsd !== 0
              ? Number(((dailyNetProfitUsd / denominatorBase) * 100).toFixed(2))
              : Number(stats.totalPnlPct.toFixed(2));
        const referenceGoalUsd =
          openPositions.length > 0
            ? Math.max(0.5, (denominatorBase * activeMarginPct) / 100)
            : dailyProfitTargetUsd > 0
              ? dailyProfitTargetUsd
              : Math.max(1, (configuredSizeUsd * activeMarginPct) / 100);
        const ringRatio = Math.max(
          0.06,
          Math.min(1, Math.abs(liveCircleUsd) / Math.max(0.25, referenceGoalUsd))
        );
        const ringRadius = 66;
        const ringCircumference = 2 * Math.PI * ringRadius;
        const ringOffset = Number((ringCircumference * (1 - ringRatio)).toFixed(2));
        const isLivePositive = liveCircleUsd > 0;
        const isLiveNegative = liveCircleUsd < 0;
        const strokeColor = isLivePositive
          ? '#10B981'
          : isLiveNegative
            ? '#F43F5E'
            : '#38BDF8';

        return (
          <section className="space-y-3">
            {/* Compact Micro Utility Strip for Balance & Sizing (intentionally small) */}
            <div className="rounded-xl border border-[#1E314F] bg-[#08101E] px-4 py-2 flex flex-wrap items-center justify-between gap-3 text-xs">
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1 font-mono tabular-nums">
                <div className="flex items-center gap-1.5">
                  <Coins className="w-3.5 h-3.5 text-[#F0B90B]" />
                  <span className="font-sans text-slate-400">
                    {isLiveMode
                      ? isAr
                        ? 'الرصيد المتاح:'
                        : 'Binance USDT:'
                      : isAr
                        ? 'المحفظة:'
                        : 'Equity:'}
                  </span>
                  <span className="font-bold text-white">
                    {isLiveMode
                      ? binanceSpotStatus?.usdtFreeBalance !== null &&
                        binanceSpotStatus?.usdtFreeBalance !== undefined
                        ? `$${binanceSpotStatus.usdtFreeBalance.toLocaleString('en-US', {
                            minimumFractionDigits: 2,
                            maximumFractionDigits: 2,
                          })}`
                        : '—'
                      : `$${stats.totalEquityUsd.toLocaleString('en-US', {
                          minimumFractionDigits: 2,
                          maximumFractionDigits: 2,
                        })}`}
                  </span>
                </div>
                <span className="text-slate-600" aria-hidden="true">·</span>
                <span className="text-slate-300">
                  {isAr ? 'حجم الصفقة:' : 'Order:'}{' '}
                  <strong className="text-white">${configuredSizeUsd}</strong>
                  {dynamicSizingEnabled ? (isAr ? ' (ذكي)' : ' (Dyn)') : ''}
                </span>
                <span className="text-slate-600" aria-hidden="true">·</span>
                <span className="text-slate-300">
                  {isAr ? 'النسبة المُلزمة:' : 'TP:'}{' '}
                  <strong className="text-emerald-400">+{activeMarginPct.toFixed(2)}%</strong>
                  <span className="text-slate-500 ms-1">
                    (+${activeEstimatedNetUsd.toFixed(2)})
                  </span>
                </span>
                <span className="text-slate-600" aria-hidden="true">·</span>
                <span className="text-slate-400">
                  {isAr ? 'النجاح:' : 'Win:'}{' '}
                  <strong className="text-sky-300">{stats.winRatePct.toFixed(0)}%</strong> ({stats.winsCount}W/{stats.lossesCount}L)
                </span>
              </div>

              <button
                type="button"
                disabled={saving}
                onClick={() =>
                  applyConfigPatch(
                    { earlyMomentumEntryEnabled: !earlyMomentumEntry },
                    !earlyMomentumEntry
                      ? isAr
                        ? 'تم تفعيل الدخول المبكر قبل الهدف عند تأكد الزخم الصاعد.'
                        : 'Early momentum entry enabled.'
                      : isAr
                        ? 'تم التبديل إلى انتظار التصحيح الكامل فقط.'
                        : 'Switched to pullback-only entry.'
                  )
                }
                className={`px-3 py-1 rounded-lg border text-[11px] font-bold transition-colors whitespace-nowrap ${
                  earlyMomentumEntry
                    ? 'border-emerald-400/45 bg-emerald-500/15 text-emerald-300'
                    : 'border-[#223759] bg-[#0B1528] text-slate-300'
                }`}
              >
                {earlyMomentumEntry
                  ? isAr
                    ? 'دخول مبكر عند تأكد الصعود: مفعّل ✓'
                    : 'Early Momentum Entry: ON'
                  : isAr
                    ? 'دخول مبكر عند تأكد الصعود: معطّل'
                    : 'Early Momentum Entry: OFF'}
              </button>
            </div>

            {/* Enlarged Focal Live PnL Circle + Actionable Strategy Recommendations */}
            <div className="rounded-2xl border border-[#1E314F] bg-gradient-to-b from-[#0D1A2E] to-[#08101E] p-4 sm:p-5 grid grid-cols-1 lg:grid-cols-[auto_minmax(0,1fr)] gap-5 items-center shadow-xl">
              {/* Circular Live PnL Ring */}
              <div className="flex items-center justify-center">
                <div className="relative w-44 h-44 flex items-center justify-center shrink-0">
                  <svg className="w-44 h-44 -rotate-90" viewBox="0 0 160 160" aria-hidden="true">
                    <circle
                      cx="80"
                      cy="80"
                      r={ringRadius}
                      fill="none"
                      stroke="#14233B"
                      strokeWidth="11"
                    />
                    <circle
                      cx="80"
                      cy="80"
                      r={ringRadius}
                      fill="none"
                      stroke={strokeColor}
                      strokeWidth="11"
                      strokeLinecap="round"
                      strokeDasharray={ringCircumference}
                      strokeDashoffset={ringOffset}
                      className="transition-all duration-500"
                    />
                  </svg>
                  <div className="absolute inset-0 flex flex-col items-center justify-center text-center px-3">
                    <span className="text-[10px] font-semibold text-slate-400">
                      {openPositions.length > 0
                        ? isAr
                          ? 'الربح/الخسارة اللحظية'
                          : 'Live Open PnL'
                        : isAr
                          ? 'الربح/الخسارة الصافية'
                          : 'Net Session PnL'}
                    </span>
                    <span
                      className={`font-mono text-2xl font-extrabold tabular-nums tracking-tight mt-0.5 ${
                        isLivePositive
                          ? 'text-emerald-400'
                          : isLiveNegative
                            ? 'text-rose-400'
                            : 'text-sky-300'
                      }`}
                    >
                      {liveCircleUsd >= 0 ? '+' : '−'}${Math.abs(liveCircleUsd).toFixed(2)}
                    </span>
                    <span
                      className={`font-mono text-xs font-bold tabular-nums mt-0.5 ${
                        liveCirclePct >= 0 ? 'text-emerald-300' : 'text-rose-300'
                      }`}
                    >
                      {liveCirclePct >= 0 ? '+' : ''}
                      {liveCirclePct.toFixed(2)}%
                    </span>
                    <span className="text-[10px] text-slate-400 mt-1">
                      {openPositions.length > 0
                        ? isAr
                          ? `${openPositions.length} صفقة مفتوحة`
                          : `${openPositions.length} live open`
                        : isAr
                          ? `الهدف +${activeMarginPct.toFixed(1)}%`
                          : `Target +${activeMarginPct.toFixed(1)}%`}
                    </span>
                  </div>
                </div>
              </div>

              {/* Surrounding Autonomous Spot Lifecycle + High-Density Metrics */}
              <div className="space-y-3.5 min-w-0">
                <div className="grid grid-cols-2 sm:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x sm:rtl:divide-x-reverse divide-[#182945] border-b border-[#182945] pb-3 font-mono tabular-nums">
                  <div className="px-3 py-1.5">
                    <div className="font-sans text-[11px] text-slate-400">
                      {isAr ? 'العائم اللحظي' : 'Floating Open'}
                    </div>
                    <div
                      className={`text-base font-bold mt-0.5 ${
                        liveOpenFloatingUsd >= 0 ? 'text-emerald-400' : 'text-rose-400'
                      }`}
                    >
                      {liveOpenFloatingUsd >= 0 ? '+' : '−'}${Math.abs(liveOpenFloatingUsd).toFixed(2)}
                    </div>
                  </div>
                  <div className="px-3 py-1.5">
                    <div className="font-sans text-[11px] text-slate-400">
                      {isAr ? 'ربح اليوم المحقق' : 'Today Realized'}
                    </div>
                    <div
                      className={`text-base font-bold mt-0.5 ${
                        dailyNetProfitUsd >= 0 ? 'text-emerald-300' : 'text-rose-400'
                      }`}
                    >
                      {dailyNetProfitUsd >= 0 ? '+' : '−'}${Math.abs(dailyNetProfitUsd).toFixed(2)}
                    </div>
                  </div>
                  <div className="px-3 py-1.5">
                    <div className="font-sans text-[11px] text-slate-400">
                      {isAr ? 'الصافي الإجمالي' : 'Cumulative PnL'}
                    </div>
                    <div
                      className={`text-base font-bold mt-0.5 ${
                        stats.totalPnlUsd >= 0 ? 'text-white' : 'text-rose-400'
                      }`}
                    >
                      {stats.totalPnlUsd >= 0 ? '+' : '−'}${Math.abs(stats.totalPnlUsd).toFixed(2)}
                    </div>
                  </div>
                  <div className="px-3 py-1.5">
                    <div className="font-sans text-[11px] text-slate-400">
                      {isAr ? 'معامل الربح والنجاح' : 'Win & PF'}
                    </div>
                    <div className="text-base font-bold text-sky-300 mt-0.5">
                      {stats.winRatePct.toFixed(0)}%{' '}
                      <span className="text-xs text-slate-400 font-normal">
                        PF {stats.profitFactor >= 99 ? '∞' : stats.profitFactor.toFixed(1)}
                      </span>
                    </div>
                  </div>
                </div>

                {/* 3-Stage Autonomous Spot Lifecycle */}
                {(() => {
                  const leader = autoTradingStatus?.autoSelectedLeader ?? inspectedCandidates[0] ?? null;
                  const activePos = openPositions[0] ?? null;
                  const activeLeaderExitUsd = leader
                    ? leader.expectedNetProfitUsd ??
                      Number(((configuredSizeUsd * (leader.expectedNetProfitPct ?? activeMarginPct)) / 100).toFixed(2))
                    : activeEstimatedNetUsd;
                  const activeLeaderPct = leader
                    ? leader.expectedNetProfitPct ?? leader.targetProfitPct
                    : activeMarginPct;
                  return (
                    <div className="grid grid-cols-1 md:grid-cols-3 divide-y md:divide-y-0 md:divide-x md:rtl:divide-x-reverse divide-[#162640] text-xs">
                      <div className="py-2 md:pe-4 space-y-1">
                        <div className="text-[11px] font-semibold text-sky-300">
                          {isAr ? '01. الاختيار الذاتي للعملة' : '01. Autonomous Coin Pick'}
                        </div>
                        {activePos ? (
                          <div className="font-mono font-bold text-white">
                            {activePos.symbol}{' '}
                            <span className="font-sans text-[11px] font-medium text-emerald-300">
                              {isAr ? 'صفقة مفتوحة حالياً' : 'Active Spot Trade'}
                            </span>
                          </div>
                        ) : leader ? (
                          <>
                            <div className="flex items-center gap-1.5 font-mono font-bold text-white">
                              <span>{leader.symbol}</span>
                              <span className="text-slate-600" aria-hidden="true">·</span>
                              <span className="text-[#F0B90B]">
                                {isAr ? leader.importanceLabelAr || 'الأهم' : leader.importanceLabelEn || 'Top Pick'} ({leader.importanceScore ?? leader.score})
                              </span>
                            </div>
                            <div className="text-[11px] text-slate-400 truncate">
                              {(isAr ? leader.strategySignalsAr : leader.strategySignalsEn)?.join(' · ') ||
                                (isAr ? 'مراقبة التوافق الفوري' : 'Live confluence')}
                            </div>
                          </>
                        ) : (
                          <div className="text-[11px] text-slate-400">
                            {isAr ? 'يفحص السوق لاختيار أعلى أهمية' : 'Scanning for top importance'}
                          </div>
                        )}
                      </div>

                      <div className="py-2 md:px-4 space-y-1">
                        <div className="text-[11px] font-semibold text-emerald-300">
                          {isAr ? '02. الدخول الآلي المحسوب' : '02. Automated Entry'}
                        </div>
                        {activePos ? (
                          <>
                            <div className="font-mono font-bold tabular-nums text-white">
                              ${formatPrice(activePos.entryPrice)}{' '}
                              <span className="text-[11px] font-normal text-slate-400">
                                ({isAr ? 'حجم' : 'Size'} ${activePos.initialNotionalUsd.toFixed(0)})
                              </span>
                            </div>
                            <div className="text-[11px] text-slate-400">
                              {makerEntryChaseEnabled
                                ? isAr
                                  ? 'شراء Maker عند أفضل سيولة'
                                  : 'Maker liquidity entry'
                                : isAr
                                  ? 'تنفيذ فوري عند تأكيد الشراء'
                                  : 'Instant Spot buy fill'}
                            </div>
                          </>
                        ) : leader ? (
                          <>
                            <div className="font-mono font-bold tabular-nums text-white">
                              ${formatPrice(leader.entryAnchorPrice)}{' '}
                              <span
                                className={`text-[11px] font-sans font-semibold ${
                                  leader.verdict === 'enter_now' || leader.verdict === 'momentum_pre_entry'
                                    ? 'text-emerald-400'
                                    : 'text-amber-300'
                                }`}
                              >
                                ({isAr ? leader.verdictLabelAr : leader.verdictLabelEn})
                              </span>
                            </div>
                            <div className="text-[11px] text-slate-400 truncate">
                              {isAr
                                ? `ضغط الشراء ${leader.takerBuyPct.toFixed(0)}% · فارق ${leader.distancePct >= 0 ? '+' : ''}${leader.distancePct.toFixed(2)}%`
                                : `Buyers ${leader.takerBuyPct.toFixed(0)}% · ${leader.distancePct >= 0 ? '+' : ''}${leader.distancePct.toFixed(2)}%`}
                            </div>
                          </>
                        ) : (
                          <div className="text-[11px] text-slate-400">
                            {isAr ? 'بانتظار تأكيد السيولة والعتبة' : 'Awaiting threshold & flow'}
                          </div>
                        )}
                      </div>

                      <div className="py-2 md:ps-4 space-y-1">
                        <div className="text-[11px] font-semibold text-[#F0B90B]">
                          {isAr ? '03. الخروج الآلي بالربح والتدوير' : '03. Auto Profit Exit & Rotate'}
                        </div>
                        {activePos ? (
                          <>
                            <div className="font-mono font-bold tabular-nums text-emerald-400">
                              ${formatPrice(activePos.tp1)}{' '}
                              <span className="text-[11px] font-normal text-slate-300">
                                ({isAr ? 'هدف آلي' : 'Auto TP'})
                              </span>
                            </div>
                            <div className="text-[11px] text-slate-400 truncate">
                              {useMakerLimitExit
                                ? isAr
                                  ? 'أمر بيع Limit تلقائي + تدوير بعد الربح'
                                  : 'Maker Limit sell + auto-rotate'
                                : isAr
                                  ? 'إغلاق آلي وتتبع قمة عند الهدف'
                                  : 'Auto close + trailing TP'}
                            </div>
                          </>
                        ) : (
                          <>
                            <div className="font-mono font-bold tabular-nums text-emerald-400">
                              +{activeLeaderPct.toFixed(2)}% (+${activeLeaderExitUsd.toFixed(2)})
                            </div>
                            <div className="text-[11px] text-slate-400 truncate">
                              {leader?.autoExitTargetPrice
                                ? isAr
                                  ? `سعر البيع المخطط $${formatPrice(leader.autoExitTargetPrice)} · بدون SL`
                                  : `Planned Exit $${formatPrice(leader.autoExitTargetPrice)}`
                                : isAr
                                  ? 'بيع تلقائي عند الهدف ثم الانتقال للأقوى'
                                  : 'Auto-sell at profit then rotate'}
                            </div>
                          </>
                        )}
                      </div>
                    </div>
                  );
                })()}

                {/* Profit Optimization Suggestion + One-Click Apply */}
                <div className="pt-2 border-t border-[#162640] flex flex-wrap items-center justify-between gap-3">
                  <div className="space-y-0.5 min-w-0 flex-1">
                    <div className="flex items-center gap-1.5 text-xs font-bold text-sky-300">
                      <Sparkles className="w-3.5 h-3.5 text-[#F0B90B] shrink-0" />
                      <span>
                        {isAr
                          ? 'الضبط المقترح للسكالبينغ الفوري التلقائي (بدون وقف خسارة):'
                          : 'Recommended Autonomous Spot Setup (Spot Hold):'}
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-300 leading-relaxed">
                      {isAr
                        ? 'عتبة دخول 63 مع هدف ربح تلقائي +1.6%، تتبع القمة 0.45%، وأمر بيع معلق Limit TP مع تدوير تلقائي إلى أقوى عملة بعد كل ربح.'
                        : 'Min Score 63, +1.6% automated exit + 0.45% trailing TP, Maker Limit TP, and auto-rotation to the #1 pair.'}
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={saving}
                    onClick={handleApplyRecommendedGoldenPreset}
                    className="px-3.5 py-1.5 rounded-lg bg-[#F0B90B] hover:bg-amber-300 text-[#09101E] text-xs font-bold transition-colors whitespace-nowrap shrink-0"
                  >
                    {isAr ? 'تطبيق الضبط الذكي (63 · +1.6%)' : 'Apply Active Preset (63 · +1.6%)'}
                  </button>
                </div>
              </div>
            </div>
          </section>
        );
      })()}

      {/* 3. EXPANDED 2-COLUMN LIVE TERMINAL WORKSPACE */}
      <div className="grid grid-cols-1 xl:grid-cols-[minmax(0,1fr)_360px] gap-5 items-start">
        {/* PRIMARY WORKSPACE (Wide Center Stage) */}
        <main className="space-y-5 min-w-0">
          {/* Live Pipeline Status & Signal Bridge Strip */}
          <section className="rounded-2xl border border-[#1E314F] bg-[#091222] p-4 space-y-3 shadow-lg">
            <div className="grid grid-cols-2 lg:grid-cols-4 divide-y lg:divide-y-0 lg:divide-x lg:rtl:divide-x-reverse divide-[#162640]">
              <div className="px-3 py-1.5">
                <div className="flex items-center justify-between text-[11px]">
                  <span className="text-slate-400">{isAr ? '1. تأكيد الرصيد' : '1. Balance Check'}</span>
                  <span className={`font-mono font-bold ${balanceGate.ok ? 'text-emerald-400' : 'text-rose-400'}`}>
                    {balanceGate.ok ? 'OK' : 'LOW'}
                  </span>
                </div>
                <div className="mt-1 font-mono text-xs font-bold tabular-nums text-white truncate">
                  {balanceGate.availableBalanceUsd !== null
                    ? `$${balanceGate.availableBalanceUsd.toFixed(0)} / $${balanceGate.requiredOrderUsd.toFixed(0)}`
                    : isAr
                      ? 'بانتظار الربط'
                      : 'Pending API'}
                </div>
              </div>

              <div className="px-3 py-1.5">
                <div className="flex items-center justify-between text-[11px]">
                  <span className="text-slate-400">{isAr ? '2. جسر الإشارات' : '2. Verified Bridge'}</span>
                  <span className="font-mono font-bold tabular-nums text-[#F0B90B]">
                    {verifiedSignalsCount}
                  </span>
                </div>
                <div className="mt-1 text-xs font-semibold text-slate-200 truncate">
                  {prioritizeVerifiedSignals
                    ? isAr
                      ? `${verifiedSignalsCount} موثقة · ${scannedMarketCount} زوجاً`
                      : `${verifiedSignalsCount} verified · ${scannedMarketCount} scan`
                    : isAr
                      ? `${scannedMarketCount} زوجاً مفحوصاً`
                      : `${scannedMarketCount} pairs scanned`}
                </div>
              </div>

              <div className="px-3 py-1.5">
                <div className="flex items-center justify-between text-[11px]">
                  <span className="text-slate-400">{isAr ? '3. التصفية والأهمية' : '3. Filter & Rank'}</span>
                  <span className="font-mono font-bold tabular-nums text-white">{currentMinScore}+</span>
                </div>
                <div className="mt-1 text-xs font-semibold truncate">
                  {isBtcAltBlocked ? (
                    <span className="text-amber-300">
                      {isAr ? `محجوب (${btcBlockedAltCount || 'الكل'}) BTC` : 'BTC Guard Pause'}
                    </span>
                  ) : (
                    <span className="text-emerald-300 font-mono tabular-nums">
                      {isAr ? `نخبة: ${inspectionCounts.elite} · جاهز: ${inspectionCounts.ready}` : `Elite: ${inspectionCounts.elite} · Ready: ${inspectionCounts.ready}`}
                    </span>
                  )}
                </div>
              </div>

              <div className="px-3 py-1.5">
                <div className="flex items-center justify-between text-[11px]">
                  <span className="text-slate-400">{isAr ? '4. التنفيذ والخروج الآلي' : '4. Auto Entry & Exit'}</span>
                  <span className="font-mono font-bold tabular-nums text-emerald-300">
                    {openPositions.length}/{portfolio.config.maxOpenPositions}
                  </span>
                </div>
                <div className="mt-1 text-xs font-semibold text-slate-200 truncate">
                  {openPositions.length > 0
                    ? `${openPositions[0].symbol} · ${useMakerLimitExit ? 'Limit TP' : 'Auto Exit'}`
                    : queuedOpportunities.some((q) => q.readyToEnter)
                      ? isAr
                        ? `قنص ${queuedOpportunities[0].symbol}`
                        : `Ready ${queuedOpportunities[0].symbol}`
                      : isAr
                        ? 'بانتظار دخول نظيف'
                        : 'Awaiting sniper'}
                </div>
              </div>
            </div>

            {isBtcAltBlocked && queuedOpportunities.length === 0 && (
              <div className="rounded-xl border border-amber-500/30 bg-amber-950/20 px-3.5 py-2 flex flex-wrap items-center justify-between gap-3 text-xs">
                <span className="text-amber-200">
                  {isAr
                    ? `درع البيتكوين أوقف البديلات مؤقتاً بسبب تذبذب BTC (${effectiveBtcRegime?.change1hPct?.toFixed(2) ?? '-'}% ساعة).`
                    : `BTC Guard paused altcoins (${effectiveBtcRegime?.change1hPct?.toFixed(2) ?? '-'}% 1h).`}
                </span>
                <button
                  type="button"
                  disabled={saving}
                  onClick={() =>
                    applyConfigPatch(
                      { respectBtcGuard: false },
                      isAr ? 'تم فتح العملات البديلة للمراقبة والدخول.' : 'Altcoin candidates unlocked.'
                    )
                  }
                  className="px-3 py-1 rounded-lg bg-amber-400 hover:bg-amber-300 text-[#09101E] font-bold text-xs whitespace-nowrap shrink-0"
                >
                  {isAr ? 'فتح البديلات الآن' : 'Unlock Altcoins'}
                </button>
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-300 pt-2 border-t border-[#162640]">
              <div className="flex items-center gap-2 min-w-0">
                <Zap className={`w-4 h-4 shrink-0 ${portfolio.config.autoTradingEnabled ? 'text-emerald-400' : 'text-slate-500'}`} />
                <span className="truncate">
                  {autoTradingStatus?.lastSkipReason ||
                    (isAr
                      ? 'المحرك جاهز لاختيار أقوى العملات وتنفيذ الدخول والخروج الآلي عند تحقيق الربح'
                      : 'Engine ready to self-select top coins and auto-exit at configured profit')}
                </span>
              </div>
              {autoTradingStatus?.reconciliationSummary && (
                <span className="text-[11px] font-mono text-sky-300 truncate">
                  {autoTradingStatus.reconciliationSummary}
                </span>
              )}
            </div>
          </section>

          {/* PRIORITY COIN LEADERBOARD (RANKED BY IMPORTANCE, STRENGTH, PROFIT % & SIGNALS) */}
          <section className="rounded-2xl border border-[#1E314F] bg-[#091222] overflow-hidden shadow-xl">
            <div className="px-4 sm:px-5 py-3.5 border-b border-[#162640] space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="space-y-0.5">
                  <div className="flex items-center gap-2">
                    <Eye className="w-4 h-4 text-sky-400" />
                    <h2 className="text-sm font-bold text-white">
                      {isAr
                        ? `ترتيب العملات حسب الأهمية والقوة ونسبة الربح (${filteredInspected.length})`
                        : `Auto-Trader Coin Ranking (${filteredInspected.length})`}
                    </h2>
                  </div>
                  <div className="text-[11px] font-mono tabular-nums text-slate-400">
                    {isAr
                      ? `عتبة الدخول: ${currentMinScore}+ · هدف الخروج الآلي: +${activeMarginPct.toFixed(1)}% · دخول مبكر: ${earlyMomentumEntry ? 'مفعّل' : 'انتظار'} · بيع تلقائي بالربح`
                      : `Min Score: ${currentMinScore}+ · Auto TP: +${activeMarginPct.toFixed(1)}% · Automatic Profit Exit`}
                  </div>
                </div>

                {/* Sort by Importance / Profit % / Strength / Entry Readiness */}
                <div className="inline-flex flex-wrap items-center gap-1 rounded-xl border border-[#1A2D4A] bg-[#060C18] p-1 text-[11px]">
                  {([
                    { id: 'importance', ar: 'الأهمية', en: 'Importance' },
                    { id: 'profit', ar: 'نسبة الربح %', en: 'Profit %' },
                    { id: 'strength', ar: 'القوة والتوافق', en: 'Strength' },
                    { id: 'entry_readiness', ar: 'الأقرب للدخول', en: 'Ready First' },
                  ] as const).map((s) => (
                    <button
                      key={s.id}
                      type="button"
                      onClick={() => setInspectionSort(s.id)}
                      className={`px-2.5 py-1 rounded-lg font-semibold transition-colors whitespace-nowrap shrink-0 ${
                        inspectionSort === s.id
                          ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-400/40'
                          : 'text-slate-400 hover:text-slate-200 border border-transparent'
                      }`}
                    >
                      {isAr ? s.ar : s.en}
                    </button>
                  ))}
                </div>
              </div>

              {/* Filter Bar */}
              <div className="flex flex-wrap items-center gap-1 rounded-xl border border-[#162640] bg-[#060C18] p-1 text-[11px] w-fit">
                {([
                  { id: 'all', ar: `الكل (${inspectionCounts.all})`, en: `All (${inspectionCounts.all})` },
                  { id: 'elite', ar: `عالية الأهمية (${inspectionCounts.elite})`, en: `High Priority (${inspectionCounts.elite})` },
                  { id: 'ready', ar: `جاهزة للدخول (${inspectionCounts.ready})`, en: `Ready (${inspectionCounts.ready})` },
                  { id: 'waiting', ar: `تنتظر القنص (${inspectionCounts.waiting})`, en: `Wait (${inspectionCounts.waiting})` },
                  { id: 'famous', ar: `شهيرة متذبذبة (${inspectionCounts.famous})`, en: `Volatile Top (${inspectionCounts.famous})` },
                ] as const).map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setInspectionFilter(tab.id)}
                    className={`px-2.5 py-1 rounded-lg font-semibold transition-colors whitespace-nowrap shrink-0 ${
                      inspectionFilter === tab.id
                        ? 'bg-[#172A4A] text-white border border-sky-400/35'
                        : 'text-slate-400 hover:text-slate-200 border border-transparent'
                    }`}
                  >
                    {isAr ? tab.ar : tab.en}
                  </button>
                ))}
              </div>
            </div>

            {filteredInspected.length === 0 ? (
              <div className="px-5 py-8 text-center text-xs text-slate-400 space-y-2.5">
                <p>
                  {inspectedCandidates.length === 0
                    ? isAr
                      ? 'لا توجد عملات مفحوصة بعد — اضغط «فحص السوق» لتحميل أسعار وإشارات Binance الفورية.'
                      : 'No inspected coins yet — click Scan to load live Binance Spot analysis.'
                    : isAr
                      ? 'لا توجد عملات ضمن هذا الفلتر حالياً — اختر «الكل» لمشاهدة كامل الترتيب.'
                      : 'No coins match this filter — switch to All to view full rankings.'}
                </p>
                {onTriggerScan && inspectedCandidates.length === 0 && (
                  <button
                    type="button"
                    disabled={scanningNow}
                    onClick={handleScanRefresh}
                    className="px-3.5 py-1.5 rounded-lg bg-emerald-500 text-[#04140E] text-xs font-bold whitespace-nowrap"
                  >
                    {isAr ? 'فحص السوق الآن' : 'Scan Market Now'}
                  </button>
                )}
              </div>
            ) : (
              <div className="p-4 grid grid-cols-1 md:grid-cols-2 gap-3.5">
                {filteredInspected.map((item, idx) => {
                  const originMeta = getOriginMeta(item.signalOrigin, undefined, isAr);
                  const isReadyNow =
                    item.verdict === 'enter_now' || item.verdict === 'momentum_pre_entry';
                  const isWaiting =
                    item.verdict === 'waiting_pullback' || item.verdict === 'waiting_flow';
                  const verdictCls =
                    item.verdict === 'enter_now'
                      ? 'text-emerald-400'
                      : item.verdict === 'momentum_pre_entry'
                        ? 'text-sky-300'
                        : isWaiting
                          ? 'text-amber-300'
                          : 'text-rose-300';
                  const cardBorderCls = isReadyNow
                    ? 'border-emerald-500/45 bg-[#081523]'
                    : isWaiting
                      ? 'border-[#213659] bg-[#070E1C]'
                      : 'border-[#192843] bg-[#070D19]';
                  const impScore = item.importanceScore ?? item.score;
                  const impTier = item.importanceTier ?? (impScore >= 82 ? 'elite' : impScore >= 70 ? 'high' : 'standard');
                  const impCls =
                    impTier === 'elite'
                      ? 'text-[#F0B90B]'
                      : impTier === 'high'
                        ? 'text-emerald-300'
                        : 'text-slate-300';
                  const netProfitPct = item.expectedNetProfitPct ?? item.targetProfitPct;
                  const netProfitUsd =
                    item.expectedNetProfitUsd ??
                    Number(((configuredSizeUsd * netProfitPct) / 100).toFixed(2));
                  const exitTpPrice =
                    item.autoExitTargetPrice ??
                    Number((item.livePrice * (1 + (netProfitPct + roundTripFeePct) / 100)).toFixed(8));
                  const signalsText =
                    (isAr ? item.strategySignalsAr : item.strategySignalsEn)?.join(' · ') ||
                    originMeta.label;
                  const synthOpp: QueuedAutoOpportunity = {
                    symbol: item.symbol,
                    baseAsset: item.baseAsset,
                    timeframe: item.timeframe,
                    strategyLabelAr: isAr ? item.verdictLabelAr : item.verdictLabelEn,
                    strategyLabelEn: item.verdictLabelEn,
                    signalOrigin: item.signalOrigin,
                    compositeScore: item.score,
                    pillarsPassed: isReadyNow ? 5 : 4,
                    pillarsTotal: 6,
                    livePrice: item.livePrice,
                    entryPrice: item.entryAnchorPrice,
                    distancePct: item.distancePct,
                    targetExitPrice: exitTpPrice,
                    expectedGrossPct: Number((netProfitPct + roundTripFeePct).toFixed(2)),
                    expectedNetPct: netProfitPct,
                    expectedNetUsd: netProfitUsd,
                    orderUsd: configuredSizeUsd,
                    readyToEnter: isReadyNow,
                    blockerAr: item.reasonAr,
                    blockerEn: item.reasonEn,
                  };

                  return (
                    <article
                      key={item.symbol}
                      className={`rounded-xl border p-4 flex flex-col justify-between gap-3 transition-colors hover:border-sky-400/50 ${cardBorderCls}`}
                    >
                      {/* Top Header: Rank, Symbol, Importance & Strength */}
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0 space-y-1">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="font-mono text-xs font-bold text-slate-400">
                              #{idx + 1}
                            </span>
                            <span className="font-mono text-sm font-bold text-white">
                              {item.symbol}
                            </span>
                            <span className="text-slate-600 text-xs" aria-hidden="true">·</span>
                            <span className="font-mono text-[11px] text-sky-300">
                              {item.timeframe}
                            </span>
                            <span className="text-slate-600 text-xs" aria-hidden="true">·</span>
                            <span className={`text-[11px] font-semibold ${originMeta.cls}`}>
                              {originMeta.label}
                            </span>
                            {item.isFamousScalpPair && (
                              <>
                                <span className="text-slate-600 text-xs" aria-hidden="true">·</span>
                                <span className="text-[11px] font-semibold text-[#F0B90B]">
                                  {isAr ? 'نشطة شهيرة' : 'Top Pair'}
                                </span>
                              </>
                            )}
                          </div>
                          <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-mono tabular-nums">
                            <span className={`font-sans font-bold ${impCls}`}>
                              {isAr ? item.importanceLabelAr || 'أولوية' : item.importanceLabelEn || 'Priority'} ({impScore}/100)
                            </span>
                            <span className="text-slate-600" aria-hidden="true">·</span>
                            <span className="text-slate-300">
                              {isAr ? `قوة ${item.strengthGrade || 'B'} (${item.score})` : `Grade ${item.strengthGrade || 'B'} (${item.score})`}
                            </span>
                            <span className="text-slate-600" aria-hidden="true">·</span>
                            <span className="text-sky-300">
                              {item.alignedStrategiesCount ?? 1}/{item.totalStrategies ?? 7} {isAr ? 'توافق' : 'aligned'}
                            </span>
                          </div>
                        </div>

                        <div className="text-end shrink-0">
                          <div className={`text-xs font-bold ${verdictCls}`}>
                            {isAr ? item.verdictLabelAr : item.verdictLabelEn}
                          </div>
                          <div className="font-mono text-[11px] font-bold tabular-nums text-emerald-400 mt-0.5">
                            +{netProfitPct.toFixed(2)}% (+${netProfitUsd.toFixed(2)})
                          </div>
                        </div>
                      </div>

                      {/* Tabular 4-Column Execution Strip */}
                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 py-2.5 border-y border-[#142238] font-mono tabular-nums text-xs">
                        <div>
                          <div className="font-sans text-[10px] text-slate-400">
                            {isAr ? 'السعر الحي' : 'Live Price'}
                          </div>
                          <div className="font-bold mt-0.5">
                            <LivePriceReadout price={item.livePrice} baseClassName="text-white" />
                          </div>
                          <div className="text-[10px] text-slate-400 truncate">
                            {isAr ? 'دخول' : 'Entry'} ${formatPrice(item.entryAnchorPrice)}
                          </div>
                        </div>

                        <div>
                          <div className="font-sans text-[10px] text-slate-400">
                            {isAr ? 'البيع الآلي بالربح' : 'Auto Profit Exit'}
                          </div>
                          <div className="font-bold text-emerald-400 mt-0.5">
                            ${formatPrice(exitTpPrice)}
                          </div>
                          <div className="text-[10px] text-slate-400">
                            {isAr ? `مدى +${item.projectedMovePct.toFixed(1)}%` : `Room +${item.projectedMovePct.toFixed(1)}%`}
                          </div>
                        </div>

                        <div>
                          <div className="font-sans text-[10px] text-slate-400">
                            {isAr ? 'تدفق الشراء' : 'Buyer Flow'}
                          </div>
                          <div className={`font-bold mt-0.5 ${item.takerBuyPct >= 54 ? 'text-emerald-300' : 'text-slate-200'}`}>
                            {item.takerBuyPct.toFixed(0)}%
                          </div>
                          <div className="text-[10px] text-slate-400">
                            Vol {item.volumeRatio.toFixed(1)}× · RSI {item.rsi.toFixed(0)}
                          </div>
                        </div>

                        <div className="sm:text-end">
                          <div className="font-sans text-[10px] text-slate-400">
                            {isAr ? 'المسافة للدخول' : 'Distance'}
                          </div>
                          <div
                            className={`font-bold mt-0.5 ${
                              Math.abs(item.distancePct) <= 0.6 ? 'text-emerald-300' : 'text-amber-300'
                            }`}
                          >
                            {item.distancePct >= 0 ? '+' : ''}
                            {item.distancePct.toFixed(2)}%
                          </div>
                          <div className="text-[10px] text-slate-400">
                            {item.mtfAligned ? 'MTF ✓' : item.macdImproving ? 'MACD ↑' : isAr ? 'مراقبة' : 'Watch'}
                          </div>
                        </div>
                      </div>

                      {/* Strategy Signals + Clear Decision Reason */}
                      <div className="space-y-1">
                        <div className="text-[11px] font-medium text-sky-300 truncate">
                          {isAr ? 'الإشارات المؤكدة:' : 'Signals:'} {signalsText}
                        </div>
                        <p className="text-[11px] text-slate-300 leading-relaxed line-clamp-2">
                          {isAr ? item.reasonAr : item.reasonEn}
                        </p>
                      </div>

                      {/* Card Footer */}
                      <div className="flex items-center justify-between gap-2 pt-1">
                        <span className="text-[10px] font-mono tabular-nums text-slate-400">
                          {item.quoteVolumeUsd
                            ? `${isAr ? 'سيولة 24س' : '24h Vol'} $${(item.quoteVolumeUsd / 1_000_000).toFixed(1)}M`
                            : `${isAr ? 'حجم' : 'Vol'} ${item.volumeRatio.toFixed(1)}×`}
                          {typeof item.priceChange24hPct === 'number'
                            ? ` · 24h ${item.priceChange24hPct >= 0 ? '+' : ''}${item.priceChange24hPct.toFixed(1)}%`
                            : ''}
                        </span>
                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            onClick={() => onOpenChart(item.symbol, item.timeframe)}
                            className="px-2.5 py-1 rounded-lg border border-[#223657] text-[11px] text-slate-300 hover:text-white whitespace-nowrap"
                          >
                            {isAr ? 'شارت' : 'Chart'}
                          </button>
                          {onOpenOpportunity && (
                            <button
                              type="button"
                              disabled={openingSymbol === item.symbol}
                              onClick={() => handleManualOpenCandidate(synthOpp)}
                              className={`px-3 py-1 rounded-lg text-[11px] font-bold transition-colors disabled:opacity-50 whitespace-nowrap ${
                                isReadyNow
                                  ? 'bg-emerald-500 hover:bg-emerald-400 text-[#04140E]'
                                  : 'bg-[#172844] hover:bg-[#1E355B] text-sky-200'
                              }`}
                            >
                              {openingSymbol === item.symbol
                                ? '...'
                                : isAr
                                  ? isReadyNow
                                    ? 'دخول فوري'
                                    : 'دخول'
                                  : 'Enter'}
                            </button>
                          )}
                        </div>
                      </div>
                    </article>
                  );
                })}
              </div>
            )}
          </section>

          {/* EXPANDED ACTIVE POSITIONS GRID */}
          <section className="rounded-2xl border border-[#1E314F] bg-gradient-to-b from-[#0C172B] to-[#08101E] p-4 sm:p-5 space-y-4 shadow-xl">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Activity className="w-4 h-4 text-emerald-400" />
                <h2 className="text-sm sm:text-base font-bold text-white">
                  {isAr
                    ? `الصفقات المفتوحة والمُدارة آلياً (${openPositions.length} / ${portfolio.config.maxOpenPositions})`
                    : `Live Managed Positions (${openPositions.length} / ${portfolio.config.maxOpenPositions})`}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setSettingsTab('live_addons')}
                className="text-xs text-sky-400 hover:text-sky-300 font-medium"
              >
                {isAr ? 'ضبط إضافات التنفيذ والتتبع ⚙' : 'Execution Add-ons ⚙'}
              </button>
            </div>

            {openPositions.length === 0 ? (
              <div className="rounded-xl border border-dashed border-[#1E314F] bg-[#070E1B] px-4 py-9 text-center space-y-2">
                <p className="text-sm font-semibold text-white">
                  {portfolio.config.autoTradingEnabled
                    ? isAr
                      ? 'البوت يراقب الآن إشارات التليجرام ومراكز الذكاء والسوق لاقتناص الدخول النظيف'
                      : 'Auto-Bot actively monitoring Telegram, Intelligence Centers & Binance for clean entry'
                    : isAr
                      ? 'لا توجد صفقات مفتوحة — اضغط «تشغيل البوت» بالأعلى أو أدخل صفقة من المرشحات بالأسفل'
                      : 'No open positions — click Start Bot above or enter a verified setup below'}
                </p>
                <p className="text-xs text-slate-400">
                  {isAr
                    ? `سيتم الدخول بمبلغ ~$${configuredSizeUsd} وبهدف ربح صافٍ +${activeMarginPct.toFixed(2)}% مع تغطية الرسوم تلقائياً.`
                    : `Each entry targets +${activeMarginPct.toFixed(2)}% net profit (+fees) with $${configuredSizeUsd} base size.`}
                </p>
              </div>
            ) : (
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                {openPositions.map((pos) => {
                  const liveScan = liveScanBySymbol.get(pos.symbol);
                  const livePrice =
                    liveScan && Number.isFinite(liveScan.price) && liveScan.price > 0
                      ? liveScan.price
                      : pos.currentPrice;
                  const liveGrossPnlUsd = (livePrice - pos.entryPrice) * pos.remainingQty;
                  const liveNetPnlUsd = Number(
                    (pos.realizedPnlUsd + liveGrossPnlUsd - pos.feesPaidUsd * 2).toFixed(2)
                  );
                  const liveNetPnlPct =
                    pos.initialNotionalUsd > 0
                      ? Number(((liveNetPnlUsd / pos.initialNotionalUsd) * 100).toFixed(2))
                      : pos.netPnlPct;
                  const span = Math.max(1e-9, pos.tp1 - pos.entryPrice);
                  const progressPct = Math.round(
                    Math.max(0, Math.min(1, (livePrice - pos.entryPrice) / span)) * 100
                  );
                  const targetNetUsd = Number(
                    ((pos.tp1 - pos.entryPrice) * pos.remainingQty - pos.feesPaidUsd * 2).toFixed(2)
                  );
                  const targetPct =
                    pos.entryPrice > 0
                      ? Number((((pos.tp1 - pos.entryPrice) / pos.entryPrice) * 100 - roundTripFeePct).toFixed(2))
                      : activeMarginPct;
                  const isWinning = liveNetPnlUsd >= 0;
                  const originMeta = getOriginMeta(undefined, pos.stageAtEntry, isAr);

                  return (
                    <article
                      key={pos.id}
                      className="rounded-xl border border-[#22395D] bg-[#070E1C] hover:border-sky-400/50 transition-colors p-4 space-y-3.5"
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div className="space-y-1">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="font-mono text-base font-bold text-white">{pos.symbol}</span>
                            <span className="text-xs text-slate-600" aria-hidden="true">·</span>
                            <span className="font-mono text-xs text-sky-300">{pos.timeframe}</span>
                            <span className="text-xs text-slate-600" aria-hidden="true">·</span>
                            <span className={`text-[11px] font-semibold ${originMeta.cls}`}>
                              {originMeta.label}
                            </span>
                            <span className="text-xs text-slate-600" aria-hidden="true">·</span>
                            <span
                              className={`text-[11px] font-semibold ${
                                pos.executionMode === 'live_binance' ? 'text-[#F0B90B]' : 'text-slate-400'
                              }`}
                            >
                              {pos.executionMode === 'live_binance' ? 'Live' : 'Paper'}
                            </span>
                          </div>
                          <div className="text-[11px] font-mono tabular-nums text-slate-400">
                            ${pos.initialNotionalUsd.toFixed(0)} · {pos.remainingQty.toFixed(4)} {pos.baseAsset} ·{' '}
                            <span className="font-sans">{formatDurationShort(pos.openedAt, nowClock, isAr)}</span>
                          </div>
                        </div>

                        <div className="text-end font-mono tabular-nums shrink-0">
                          <div className={`text-xl font-bold ${isWinning ? 'text-emerald-400' : 'text-rose-400'}`}>
                            {liveNetPnlUsd >= 0 ? '+' : '−'}${Math.abs(liveNetPnlUsd).toFixed(2)}
                          </div>
                          <div className={`text-[11px] font-semibold ${isWinning ? 'text-emerald-300' : 'text-rose-300'}`}>
                            {liveNetPnlPct >= 0 ? '+' : ''}
                            {liveNetPnlPct.toFixed(2)}%
                          </div>
                        </div>
                      </div>

                      <div className="grid grid-cols-4 gap-2 py-2.5 border-y border-[#142238] font-mono tabular-nums text-xs">
                        <div>
                          <div className="text-[10px] font-sans text-slate-400">
                            {isAr ? 'الحماية (بدون وقف)' : 'Spot DCA'}
                          </div>
                          <div className="text-sky-300 font-semibold">
                            {smartDcaEnabled ? `DCA -${dcaTriggerDraft}%` : isAr ? 'صبر Spot' : 'Hold'}
                          </div>
                        </div>
                        <div>
                          <div className="text-[10px] font-sans text-slate-400">{isAr ? 'الدخول' : 'Entry'}</div>
                          <div className="text-slate-200 font-semibold">${formatPrice(pos.entryPrice)}</div>
                        </div>
                        <div>
                          <div className="text-[10px] font-sans text-slate-400">{isAr ? 'الحي' : 'Live'}</div>
                          <div className="font-bold">
                            <LivePriceReadout price={livePrice} baseClassName="text-white" />
                          </div>
                        </div>
                        <div className="text-end">
                          <div className="text-[10px] font-sans text-slate-400">{isAr ? 'الهدف TP1' : 'TP1'}</div>
                          <div className="text-emerald-400 font-bold">${formatPrice(pos.tp1)}</div>
                        </div>
                      </div>

                      {/* Price Ladder Progress */}
                      <div className="space-y-1.5">
                        <div className="flex items-center justify-between text-[11px] font-mono tabular-nums">
                          <span className="font-sans text-slate-400">
                            {isAr ? 'مسار السعر نحو الهدف' : 'Price Ladder to TP1'}
                          </span>
                          <span className="text-emerald-300 font-semibold">
                            {progressPct}% · +${Math.max(0, targetNetUsd).toFixed(2)} (+{Math.max(0, targetPct).toFixed(2)}%)
                          </span>
                        </div>
                        <div className="h-2 w-full rounded-full bg-[#122036] overflow-hidden p-0.5">
                          <div
                            className={`h-full rounded-full transition-all duration-300 ${
                              isWinning
                                ? 'bg-gradient-to-r from-sky-500 to-emerald-400'
                                : 'bg-amber-400'
                            }`}
                            style={{ width: `${Math.max(5, progressPct)}%` }}
                          />
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                        <div className="text-[11px] text-slate-400 font-mono truncate max-w-[260px]">
                          {pos.binanceExitOrderId &&
                          (pos.binanceExitOrderStatus === 'NEW' ||
                            pos.binanceExitOrderStatus === 'PARTIALLY_FILLED')
                            ? isAr
                              ? `خروج آلي Limit #${pos.binanceExitOrderId} @ $${formatPrice(pos.binanceExitOrderPrice || pos.tp1)}`
                              : `Auto Limit #${pos.binanceExitOrderId} @ $${formatPrice(pos.binanceExitOrderPrice || pos.tp1)}`
                            : pos.trailingTpArmed
                              ? isAr
                                ? `بيع آلي بتتبع القمة ($${formatPrice(pos.peakProfitPrice || livePrice)})`
                                : `Auto Trailing TP ($${formatPrice(pos.peakProfitPrice || livePrice)})`
                              : (pos.dcaCount ?? 0) > 0
                                ? isAr
                                  ? `تعزيز DCA ×${pos.dcaCount} · بيع آلي @ $${formatPrice(pos.tp1)}`
                                  : `DCA ×${pos.dcaCount} · Auto TP @ $${formatPrice(pos.tp1)}`
                                : isAr
                                  ? `بيع آلي تلقائي عند $${formatPrice(pos.tp1)}`
                                  : `Auto-sell triggered @ $${formatPrice(pos.tp1)}`}
                        </div>

                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => onOpenChart(pos.symbol, pos.timeframe)}
                            className="px-2.5 py-1.5 rounded-lg border border-[#223657] text-xs text-slate-300 hover:text-white"
                          >
                            {isAr ? 'شارت' : 'Chart'}
                          </button>
                          <button
                            type="button"
                            disabled={closingId === pos.id}
                            onClick={() => handleCloseTrade(pos.id, pos.symbol)}
                            className="px-3.5 py-1.5 rounded-lg bg-rose-500 border border-rose-600 text-xs font-bold text-white hover:bg-rose-600 transition-colors disabled:opacity-50"
                          >
                            {closingId === pos.id
                              ? isAr
                                ? 'جاري الإغلاق...'
                                : 'Closing...'
                              : isAr
                                ? 'بيع وإغلاق فوري'
                                : 'Sell Now'}
                          </button>
                        </div>
                      </div>
                    </article>
                  );
                })}
              </div>
            )}
          </section>

          {/* VERIFIED OPPORTUNITIES QUEUE (TELEGRAM + INTELLIGENCE CENTERS) */}
          <section className="rounded-2xl border border-[#1E314F] bg-gradient-to-b from-[#0C172B] to-[#08101E] p-4 sm:p-5 space-y-4 shadow-xl">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Crosshair className="w-4 h-4 text-sky-400" />
                <h2 className="text-sm sm:text-base font-bold text-white">
                  {isAr
                    ? `الصفقات الموثقة والمرشحة بنسبة الربح المحددة (${queuedOpportunities.length})`
                    : `Verified Signal & Auto Queue (${queuedOpportunities.length})`}
                </h2>
              </div>
              {autoTradingStatus?.waitingEntryTarget && (
                <span className="text-xs font-mono tabular-nums text-sky-300">
                  {isAr ? 'القنص التالي:' : 'Sniping:'} {autoTradingStatus.waitingEntryTarget.symbol} @ $
                  {formatPrice(autoTradingStatus.waitingEntryTarget.entryPrice)}
                </span>
              )}
            </div>

            {queuedOpportunities.length === 0 ? (
              <div className="rounded-xl border border-dashed border-[#1E314F] bg-[#070E1B] px-4 py-8 text-center text-xs text-slate-400">
                {isAr
                  ? 'لا توجد مرشحات مكتملة الشروط حالياً — فور صدور إشارة تليجرام موثقة أو تأكيد من مركز الذكاء ستظهر هنا وتدخل آلياً.'
                  : 'No threshold-qualified setups yet — verified Telegram & Intelligence signals appear automatically.'}
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                {queuedOpportunities.map((q) => {
                  const originMeta = getOriginMeta(q.signalOrigin, undefined, isAr);
                  return (
                    <article
                      key={q.symbol}
                      className="rounded-xl border border-[#1E314F] bg-[#070E1C] hover:border-sky-400/50 transition-colors p-4 flex flex-col justify-between gap-3"
                    >
                      <div className="space-y-2.5">
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="font-mono text-sm font-bold text-white">{q.symbol}</span>
                              <span className="text-xs text-slate-600" aria-hidden="true">·</span>
                              <span className="font-mono text-xs text-sky-300">{q.timeframe}</span>
                              <span className="text-xs text-slate-600" aria-hidden="true">·</span>
                              <span className={`text-[11px] font-bold ${originMeta.cls}`}>
                                {originMeta.label}
                              </span>
                            </div>
                            <div className="text-[11px] text-slate-400 mt-0.5">
                              {isAr ? q.strategyLabelAr : q.strategyLabelEn} · {q.pillarsPassed}/{q.pillarsTotal}
                            </div>
                          </div>

                          <div className="text-end font-mono tabular-nums">
                            <div className="text-sm font-bold text-white">{q.compositeScore}/100</div>
                            <div className={`text-[11px] font-semibold ${q.readyToEnter ? 'text-emerald-400' : 'text-amber-300'}`}>
                              {q.readyToEnter
                                ? isAr
                                  ? 'جاهزة للدخول'
                                  : 'Ready Now'
                                : isAr
                                  ? `انتظار ${Math.abs(q.distancePct).toFixed(2)}%`
                                  : `Wait ${Math.abs(q.distancePct).toFixed(2)}%`}
                            </div>
                          </div>
                        </div>

                        <div className="grid grid-cols-2 gap-2 pt-2 border-t border-[#142238] font-mono tabular-nums text-xs">
                          <div>
                            <div className="text-[10px] font-sans text-slate-400">
                              {isAr ? 'سعر القنص / الحي' : 'Entry / Live'}
                            </div>
                            <div className="text-slate-200 flex items-center gap-1 mt-0.5">
                              <span>${formatPrice(q.entryPrice)}</span>
                              <span className="text-slate-600">/</span>
                              <LivePriceReadout price={q.livePrice} baseClassName="text-white font-semibold" />
                            </div>
                          </div>
                          <div className="text-end">
                            <div className="text-[10px] font-sans text-slate-400">
                              {isAr ? `الهدف المُحدّد ($${q.orderUsd})` : `Configured TP ($${q.orderUsd})`}
                            </div>
                            <div className="font-bold text-emerald-400 mt-0.5">
                              +${q.expectedNetUsd.toFixed(2)} (+{q.expectedNetPct.toFixed(2)}%)
                            </div>
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center justify-between gap-2 pt-2 border-t border-[#142238]">
                        <button
                          type="button"
                          onClick={() => onOpenChart(q.symbol, q.timeframe)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[#223657] text-xs text-slate-300 hover:text-white"
                        >
                          <LineChart className="w-3.5 h-3.5" />
                          <span>{isAr ? 'الشارت' : 'Chart'}</span>
                        </button>

                        {onOpenOpportunity && (
                          <button
                            type="button"
                            disabled={openingSymbol === q.symbol}
                            onClick={() => handleManualOpenCandidate(q)}
                            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-xs font-bold text-[#04140E] transition-colors disabled:opacity-50"
                          >
                            <ArrowUpRight className="w-4 h-4" />
                            <span>
                              {openingSymbol === q.symbol ? '...' : isAr ? 'دخول بالهدف المحدد' : 'Enter @ Target'}
                            </span>
                          </button>
                        )}
                      </div>
                    </article>
                  );
                })}
              </div>
            )}
          </section>

          {/* CLOSED TRADES LEDGER */}
          <section className="rounded-2xl border border-[#1E314F] bg-gradient-to-b from-[#0C172B] to-[#08101E] overflow-hidden shadow-xl">
            <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-4 border-b border-[#162640]">
              <div className="flex flex-wrap items-center gap-3">
                <div className="flex items-center gap-2">
                  <BarChart3 className="w-4 h-4 text-emerald-400" />
                  <h3 className="text-sm font-bold text-white">
                    {isAr
                      ? `سجل الصفقات المنتهية (${filteredClosedPositions.length})`
                      : `Closed Spot Ledger (${filteredClosedPositions.length})`}
                  </h3>
                </div>

                <div className="flex items-center gap-1 p-1 rounded-xl border border-[#182945] bg-[#060C18]">
                  {([
                    { id: 'all', ar: 'الكل', en: 'All' },
                    { id: 'live', ar: 'Binance Live', en: 'Live' },
                    { id: 'scalping', ar: 'اسكالبينغ', en: 'Scalp' },
                    { id: 'paper', ar: 'محاكاة', en: 'Paper' },
                  ] as const).map((tab) => (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => setHistoryFilter(tab.id)}
                      className={`px-2.5 py-1 rounded-lg text-[11px] font-medium transition-colors whitespace-nowrap ${
                        historyFilter === tab.id
                          ? 'bg-[#172844] text-white border border-sky-400/35'
                          : 'text-slate-400 hover:text-slate-200 border border-transparent'
                      }`}
                    >
                      {isAr ? tab.ar : tab.en}
                    </button>
                  ))}
                </div>
              </div>

              <div className="flex items-center gap-2">
                {filteredClosedPositions.length > 8 && (
                  <button
                    type="button"
                    onClick={() => setShowAllHistory((v) => !v)}
                    className="px-3 py-1.5 rounded-lg border border-[#223657] text-xs font-medium text-slate-300 hover:text-white whitespace-nowrap"
                  >
                    {showAllHistory
                      ? isAr
                        ? 'الأحدث فقط'
                        : 'Show Recent'
                      : isAr
                        ? `عرض الكل (${filteredClosedPositions.length})`
                        : `Show All (${filteredClosedPositions.length})`}
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setSettingsTab('backtest')}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#223657] text-xs font-medium text-slate-300 hover:text-white whitespace-nowrap"
                >
                  <FlaskConical className="w-3.5 h-3.5 text-sky-300" />
                  <span>{isAr ? 'مختبر الباك تست' : 'Backtest Lab'}</span>
                </button>
              </div>
            </div>

            {visibleClosed.length === 0 ? (
              <div className="px-6 py-8 text-center text-xs text-slate-400">
                {isAr ? 'لا توجد صفقات منتهية ضمن هذا التصنيف بعد.' : 'No closed Spot trades in this filter yet.'}
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[700px] text-xs">
                  <thead>
                    <tr className="border-b border-[#162640] bg-[#070E1C] text-slate-400">
                      <th className="py-3 px-5 text-start font-medium">{isAr ? 'العملة والمصدر' : 'Pair & Source'}</th>
                      <th className="py-3 px-3 text-start font-medium">{isAr ? 'النتيجة' : 'Outcome'}</th>
                      <th className="py-3 px-3 text-end font-medium">{isAr ? 'الدخول → الخروج' : 'Entry → Exit'}</th>
                      <th className="py-3 px-3 text-end font-medium">{isAr ? 'العائد %' : 'Return %'}</th>
                      <th className="py-3 px-3 text-end font-medium">{isAr ? 'الصافي $' : 'Net PnL $'}</th>
                      <th className="py-3 px-5 text-end font-medium">{isAr ? 'الإغلاق' : 'Closed'}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#132036]">
                    {visibleClosed.map((pos) => {
                      const win = pos.netPnlUsd > 0;
                      const st = getStatusLabel(pos.status, isAr);
                      const origin = getOriginMeta(undefined, pos.stageAtEntry, isAr);
                      return (
                        <tr key={pos.id} className="hover:bg-[#101E36] transition-colors">
                          <td className="py-3 px-5">
                            <div className="font-mono font-bold text-white">
                              {pos.symbol} <span className="text-sky-300 font-normal">· {pos.timeframe}</span>
                              {pos.executionMode === 'live_binance' && (
                                <span className="ms-1.5 text-[10px] font-bold text-[#F0B90B]">
                                  · LIVE{pos.binanceOrderId ? ` #${pos.binanceOrderId}` : ''}
                                </span>
                              )}
                            </div>
                            <div className={`text-[10px] ${origin.cls}`}>{origin.label}</div>
                          </td>
                          <td className={`py-3 px-3 font-medium ${st.cls}`}>
                            {win ? (isAr ? 'ربح · ' : 'WIN · ') : (isAr ? 'خسارة · ' : 'LOSS · ')}
                            {st.label}
                          </td>
                          <td className="py-3 px-3 text-end font-mono tabular-nums text-slate-300">
                            ${formatPrice(pos.entryPrice)} → ${formatPrice(pos.currentPrice)}
                          </td>
                          <td
                            className={`py-3 px-3 text-end font-mono font-bold tabular-nums ${
                              win ? 'text-emerald-400' : 'text-rose-400'
                            }`}
                          >
                            {pos.netPnlPct >= 0 ? '+' : ''}
                            {pos.netPnlPct.toFixed(2)}%
                          </td>
                          <td
                            className={`py-3 px-3 text-end font-mono tabular-nums ${
                              win ? 'text-emerald-300' : 'text-rose-300'
                            }`}
                          >
                            {pos.netPnlUsd >= 0 ? '+' : '−'}${Math.abs(pos.netPnlUsd).toFixed(2)}
                          </td>
                          <td className="py-3 px-5 text-end font-mono text-[11px] tabular-nums text-slate-500">
                            {formatDateTime(pos.closedAt || pos.updatedAt, lang)}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}

            {(portfolio.rotationLogs?.length ?? 0) > 0 && (
              <div className="px-5 py-3.5 border-t border-[#162640] bg-[#070E1C] space-y-2">
                <div className="text-xs font-semibold text-slate-300">
                  {isAr ? 'سجل التدوير الذكي وتدوير رأس المال' : 'Auto-Rotation Audit Log'}
                </div>
                <div className="space-y-1.5 text-[11px] font-mono tabular-nums text-slate-400">
                  {portfolio.rotationLogs!.slice(0, 5).map((log) => {
                    const pnl = log.realizedPnlUsd ?? 0;
                    return (
                      <div key={log.id} className="flex flex-wrap items-center justify-between gap-2">
                        <span>
                          {log.previousAsset} →{' '}
                          <span className="text-sky-300">{log.newAsset || (isAr ? 'قيد الفحص' : 'Scanning')}</span> ·{' '}
                          <span className="font-sans text-slate-300">{log.selectionReason}</span>
                        </span>
                        <span className={pnl >= 0 ? 'text-emerald-400' : 'text-rose-400'}>
                          {pnl >= 0 ? '+' : '−'}${Math.abs(pnl).toFixed(2)}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </section>
        </main>

        {/* RIGHT SIDEBAR (360px): LIVE ENGINE SUMMARY + BTC GUARD + FILTERABLE WATCHLIST */}
        <aside className="space-y-4">
          {/* Quick Mode, BTC Guard & Live Add-ons Snapshot */}
          <section className="rounded-2xl border border-[#1E314F] bg-gradient-to-b from-[#0D192E] to-[#08101E] p-4 space-y-3.5 shadow-xl shadow-black/25">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Bot className="w-4 h-4 text-emerald-400" />
                <h2 className="text-xs font-bold text-white">
                  {isAr ? 'ملخص الإعدادات والدرع الحي' : 'Live Engine & Shield Snapshot'}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setSettingsTab('live_addons')}
                className="text-[11px] font-semibold text-sky-400 hover:text-sky-300"
              >
                {isAr ? 'تخصيص ⚙' : 'Configure ⚙'}
              </button>
            </div>

            {/* Instant 2-way Style Switch */}
            <div className="grid grid-cols-2 gap-1 p-1 rounded-xl border border-[#1C2E4B] bg-[#060C18]">
              <button
                type="button"
                disabled={saving}
                onClick={() =>
                  applyConfigPatch({
                    pinnedScalpEnabled: true,
                    pinnedScalpAutoRotate: true,
                    autoStrategyMode: 'scalping_strict',
                    trendPullbackScalperEnabled: false,
                  })
                }
                className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap ${
                  isScalpMode && !portfolio.config.trendPullbackScalperEnabled
                    ? 'bg-emerald-500 text-[#04140E]'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                {isAr ? 'اسكالبينغ سريع' : 'Scalping'}
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={() =>
                  applyConfigPatch({
                    pinnedScalpEnabled: false,
                    autoStrategyMode: 'smart_confluence',
                    trendPullbackScalperEnabled: false,
                  })
                }
                className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap ${
                  !isScalpMode && !portfolio.config.trendPullbackScalperEnabled
                    ? 'bg-emerald-500 text-[#04140E]'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                {isAr ? 'تداول ذكي شامل' : 'Smart Auto'}
              </button>
            </div>

            {/* Independent Trend Pullback Scalper Mode Switch */}
            <div className="rounded-xl border border-[#1C2E4B] bg-[#060C18] p-2.5 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <div className="text-xs font-bold text-white truncate">Trend Pullback Scalper</div>
                  <div className="text-[10px] text-slate-400">
                    {isAr ? 'مستقلة: 5m/15m · صفقة 1 · بدون DCA' : 'Standalone: 5m/15m · 1 slot · No DCA'}
                  </div>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={Boolean(portfolio.config.trendPullbackScalperEnabled)}
                  disabled={saving}
                  onClick={() => {
                    const next = !portfolio.config.trendPullbackScalperEnabled;
                    void applyConfigPatch(
                      next
                        ? {
                            trendPullbackScalperEnabled: true,
                            smartDcaEnabled: false,
                            maxOpenPositions: 1,
                            pinnedScalpEnabled: false,
                          }
                        : {
                            trendPullbackScalperEnabled: false,
                          },
                      next
                        ? isAr
                          ? 'تم تفعيل Trend Pullback Scalper في التداول الآلي.'
                          : 'Trend Pullback Scalper applied to Auto-Trading.'
                        : isAr
                          ? 'تم إلغاء Trend Pullback Scalper والعودة للوضع السابق.'
                          : 'Trend Pullback Scalper disabled; reverted to standard mode.'
                    );
                  }}
                  className={`relative inline-flex h-5 w-10 shrink-0 cursor-pointer items-center rounded-full border transition-colors ${
                    portfolio.config.trendPullbackScalperEnabled
                      ? 'bg-emerald-500 border-emerald-500'
                      : 'bg-[#162238] border-[#283B5E]'
                  }`}
                >
                  <span
                    className={`inline-block h-3.5 w-3.5 transform rounded-full bg-white transition-transform ${
                      portfolio.config.trendPullbackScalperEnabled
                        ? 'ltr:translate-x-5 rtl:-translate-x-5'
                        : 'ltr:translate-x-1 rtl:-translate-x-1'
                    }`}
                  />
                </button>
              </div>
              {portfolio.config.trendPullbackScalperEnabled && (
                <div className="flex items-center justify-between gap-2 pt-1.5 border-t border-[#15243D] text-[11px]">
                  <span className="text-slate-400">{isAr ? 'الهدف الصافي:' : 'Net Target:'}</span>
                  <div className="inline-flex rounded-lg border border-[#1E2D47] bg-[#0B1220] p-0.5">
                    {([1, 2] as const).map((pct) => (
                      <button
                        key={pct}
                        type="button"
                        disabled={saving}
                        onClick={() => applyConfigPatch({ trendPullbackTargetPct: pct })}
                        className={`px-2 py-0.5 rounded font-mono font-bold ${
                          (portfolio.config.trendPullbackTargetPct ?? 1) === pct
                            ? 'bg-[#F0B90B] text-[#060A13]'
                            : 'text-slate-400 hover:text-white'
                        }`}
                      >
                        +{pct}%
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>

            {/* Concise Active Add-ons & Protection Readout */}
            <div className="divide-y divide-[#15243D] text-xs">
              <div className="py-2 flex items-center justify-between gap-2">
                <span className="text-slate-400">{isAr ? 'أولوية تليجرام والذكاء' : 'TG & Intel Bridge'}</span>
                <span className={`font-semibold ${prioritizeVerifiedSignals ? 'text-[#F0B90B]' : 'text-slate-400'}`}>
                  {prioritizeVerifiedSignals
                    ? isAr
                      ? `مفعّل (${verifiedSignalsCount} موثقة)`
                      : `ON (${verifiedSignalsCount})`
                    : isAr
                      ? 'معطّل'
                      : 'OFF'}
                </span>
              </div>
              <div className="py-2 flex items-center justify-between gap-2">
                <span className="text-slate-400">{isAr ? 'شراء Maker ذكي' : 'Maker Entry Chase'}</span>
                <span className={`font-semibold ${makerEntryChaseEnabled ? 'text-emerald-300' : 'text-slate-400'}`}>
                  {makerEntryChaseEnabled ? (isAr ? 'مفعّل' : 'ON') : isAr ? 'Market مباشر' : 'Direct Market'}
                </span>
              </div>
              <div className="py-2 flex items-center justify-between gap-2">
                <span className="text-slate-400">{isAr ? 'تدوير السيولة الراكدة' : 'Stagnant Rotation'}</span>
                <span className="font-mono text-sky-300 font-semibold">
                  {(portfolio.config.stagnantExitMinutes ?? 45) > 0
                    ? `${portfolio.config.stagnantExitMinutes ?? 45} ${isAr ? 'د' : 'm'}`
                    : isAr
                      ? 'معطّل'
                      : 'OFF'}
                </span>
              </div>
              <div className="py-2 flex items-center justify-between gap-2">
                <span className="text-slate-400">{isAr ? 'هدف الربح اليومي' : 'Daily Profit Lock'}</span>
                <span className="font-mono text-emerald-300 font-semibold">
                  {dailyProfitTargetUsd > 0 ? `+$${dailyProfitTargetUsd}` : isAr ? 'غير مقيد' : 'Unlimited'}
                </span>
              </div>
            </div>

            {/* BTC Market & Binance Spot Row */}
            <div className="pt-2.5 border-t border-[#182945] space-y-2.5">
              <div className="flex items-center justify-between gap-2 text-xs">
                <div className="flex items-center gap-1.5">
                  <Gauge className="w-3.5 h-3.5 text-sky-400" />
                  <span
                    className={`font-semibold ${
                      effectiveBtcRegime?.regime === 'risk_off'
                        ? 'text-rose-400'
                        : effectiveBtcRegime?.regime === 'caution'
                          ? 'text-amber-300'
                          : 'text-emerald-400'
                    }`}
                  >
                    {effectiveBtcRegime
                      ? isAr
                        ? effectiveBtcRegime.labelAr
                        : effectiveBtcRegime.labelEn
                      : isAr
                        ? 'مراقبة البيتكوين'
                        : 'BTC Monitor'}
                  </span>
                </div>
                {liveBtcPrice > 0 && (
                  <LivePriceReadout price={liveBtcPrice} baseClassName="text-xs font-bold text-white" />
                )}
              </div>

              <div className="flex items-center justify-between gap-2 text-[11px]">
                <button
                  type="button"
                  disabled={saving}
                  onClick={() =>
                    applyConfigPatch(
                      { respectBtcGuard: !respectBtcGuard },
                      !respectBtcGuard
                        ? isAr
                          ? 'تم تفعيل درع البيتكوين.'
                          : 'BTC Guard enabled.'
                        : isAr
                          ? 'تم تعطيل درع البيتكوين.'
                          : 'BTC Guard disabled.'
                    )
                  }
                  className={`px-2.5 py-1 rounded-lg font-semibold transition-colors ${
                    respectBtcGuard
                      ? isBtcAltBlocked
                        ? 'bg-amber-400/20 text-amber-300'
                        : 'bg-emerald-500/15 text-emerald-300'
                      : 'bg-slate-700/60 text-slate-300'
                  }`}
                >
                  {respectBtcGuard ? (isAr ? 'درع BTC: مفعّل' : 'BTC Guard ON') : isAr ? 'درع BTC: معطّل' : 'BTC Guard OFF'}
                </button>

                <span className={binanceSpotStatus?.configured ? 'text-[#F0B90B] font-semibold' : 'text-slate-400'}>
                  {binanceSpotStatus?.configured
                    ? binanceSpotStatus.canTrade
                      ? 'Binance API ✓'
                      : isAr
                        ? 'للقراءة فقط'
                        : 'Read-only'
                    : isAr
                      ? 'غير مربوط'
                      : 'Unlinked'}
                </span>
              </div>
            </div>

            {/* Compact Strategy Engine Pulse */}
            <div className="pt-2.5 border-t border-[#182945] grid grid-cols-3 gap-2 text-center">
              {strategyEngines.map((eng) => {
                const Icon = eng.icon;
                return (
                  <div key={eng.id} className="rounded-lg bg-[#070E1C] border border-[#162540] px-2 py-1.5">
                    <div className="flex items-center justify-center gap-1 text-[10px] text-slate-400">
                      <Icon className={`w-3 h-3 ${eng.cls}`} />
                      <span className="truncate">{eng.label}</span>
                    </div>
                    <div className="font-mono text-xs font-bold tabular-nums text-white mt-0.5">
                      {eng.count}
                    </div>
                  </div>
                );
              })}
            </div>
          </section>

          {/* Filterable Live Watchlist */}
          <section className="rounded-2xl border border-[#1E314F] bg-gradient-to-b from-[#0C172B] to-[#08101E] overflow-hidden shadow-xl shadow-black/25">
            <div className="px-4 py-3 border-b border-[#162640] space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 min-w-0">
                  <Radar className="w-4 h-4 text-sky-400 shrink-0" />
                  <h2 className="text-xs font-bold text-white truncate">
                    {isAr ? 'رادار العملات والنصيحة الفورية' : 'Live Watchlist & Advice'}
                  </h2>
                </div>
                <span className="font-mono text-[11px] tabular-nums text-slate-400">
                  {filteredWatchlist.length}/{scannedMarketCount}
                </span>
              </div>

              <div className="grid grid-cols-4 gap-1 p-1 rounded-xl border border-[#182945] bg-[#060C18] text-[10px]">
                {([
                  { id: 'all', ar: `الكل (${watchlistCounts.all})`, en: `All (${watchlistCounts.all})` },
                  { id: 'ready', ar: `جاهزة (${watchlistCounts.ready})`, en: `Ready (${watchlistCounts.ready})` },
                  { id: 'waiting', ar: `انتظار (${watchlistCounts.waiting})`, en: `Wait (${watchlistCounts.waiting})` },
                  { id: 'blocked', ar: `محجوبة (${watchlistCounts.blocked})`, en: `Hold (${watchlistCounts.blocked})` },
                ] as const).map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setWatchlistFilter(tab.id)}
                    className={`py-1 px-1 rounded-lg font-medium transition-colors truncate ${
                      watchlistFilter === tab.id
                        ? 'bg-[#172844] text-white border border-sky-400/35'
                        : 'text-slate-400 hover:text-slate-200 border border-transparent'
                    }`}
                  >
                    {isAr ? tab.ar : tab.en}
                  </button>
                ))}
              </div>
            </div>

            {filteredWatchlist.length === 0 ? (
              <div className="p-5 text-center space-y-2.5">
                <p className="text-xs text-slate-400">
                  {monitoredWatchlist.length === 0
                    ? isAr
                      ? 'اضغط «فحص السوق» لتحميل أسعار وتوصيات Binance.'
                      : 'Click Scan to load live Binance Spot recommendations.'
                    : isAr
                      ? 'لا توجد عملات ضمن هذا الفلتر حالياً.'
                      : 'No coins match this filter.'}
                </p>
                {onTriggerScan && monitoredWatchlist.length === 0 && (
                  <button
                    type="button"
                    disabled={scanningNow}
                    onClick={handleScanRefresh}
                    className="px-3 py-1.5 rounded-lg bg-emerald-500 text-[#04140E] text-xs font-bold"
                  >
                    {isAr ? 'فحص الآن' : 'Scan Now'}
                  </button>
                )}
              </div>
            ) : (
              <div className="divide-y divide-[#132036] max-h-[540px] overflow-y-auto">
                {filteredWatchlist.map((coin) => {
                  const statusColor =
                    coin.state === 'ready'
                      ? 'text-emerald-300'
                      : coin.state === 'waiting_pullback'
                        ? 'text-sky-300'
                        : coin.state === 'btc_guard'
                          ? 'text-amber-300'
                          : coin.state === 'orderflow_guard'
                            ? 'text-rose-300'
                            : 'text-slate-400';

                  return (
                    <button
                      type="button"
                      key={coin.symbol}
                      onClick={() => onOpenChart(coin.symbol, coin.timeframe)}
                      className="w-full text-start px-3.5 py-2.5 hover:bg-[#101E36] transition-colors space-y-1 block"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-1.5 min-w-0">
                          <span className="font-mono text-xs font-bold text-white truncate">
                            {coin.baseAsset}
                          </span>
                          <span className="font-mono text-[10px] text-slate-500">{coin.timeframe}</span>
                          <span className="text-[10px] text-slate-600" aria-hidden="true">·</span>
                          <span className={`text-[10px] font-semibold truncate ${statusColor}`}>
                            {isAr ? coin.statusLabelAr : coin.statusLabelEn}
                          </span>
                        </div>

                        <div className="text-end font-mono tabular-nums shrink-0">
                          <div className="text-xs font-semibold">
                            <LivePriceReadout price={coin.price} baseClassName="text-slate-100" />
                          </div>
                          <div
                            className={`text-[10px] ${
                              coin.priceChangePercent >= 0 ? 'text-emerald-400' : 'text-rose-400'
                            }`}
                          >
                            {coin.priceChangePercent >= 0 ? '+' : ''}
                            {coin.priceChangePercent.toFixed(2)}%
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[11px] text-slate-400 truncate">
                          {isAr ? coin.reasonAr : coin.reasonEn}
                        </span>
                        <span className="font-mono text-[10px] font-bold tabular-nums text-slate-300 shrink-0">
                          {coin.score}/100
                        </span>
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </section>
        </aside>
      </div>

      {/* 4. SPACIOUS 4-TAB POPUP SETTINGS & LIVE ADDITIONS MODAL */}
      {settingsTab && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-5 bg-black/80 backdrop-blur-md"
          onClick={() => setSettingsTab(null)}
        >
          <div
            dir={isAr ? 'rtl' : 'ltr'}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-3xl max-h-[92vh] flex flex-col rounded-3xl border border-sky-400/40 bg-gradient-to-b from-[#0E1A30] to-[#060D1A] shadow-2xl shadow-sky-500/10 text-slate-100 overflow-hidden"
          >
            {/* Modal Header */}
            <div className="px-6 py-4 border-b border-[#1E3356] flex items-center justify-between gap-4 shrink-0">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-2xl bg-gradient-to-br from-sky-500/20 to-emerald-500/10 border border-sky-400/40 flex items-center justify-center">
                  <SlidersHorizontal className="w-5 h-5 text-sky-300" />
                </div>
                <div>
                  <h3 className="text-base sm:text-lg font-bold text-white">
                    {isAr ? 'مركز إعدادات التداول الحي والإضافات الذكية' : 'Live Auto-Trading & Add-ons Studio'}
                  </h3>
                  <p className="text-xs text-slate-400">
                    {isAr
                      ? 'كل الصفقات والإعدادات في نافذة واحدة لإبقاء واجهة التحكم واسعة ومريحة.'
                      : 'All execution settings, live protections, and Backtest Lab inside one modal.'}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setSettingsTab(null)}
                className="w-9 h-9 rounded-xl border border-[#22385D] bg-[#0A1527] text-slate-300 hover:text-white flex items-center justify-center text-sm"
              >
                ✕
              </button>
            </div>

            {/* Modal Tab Switcher */}
            <div className="px-6 pt-3 pb-2 border-b border-[#162640] bg-[#070E1C] flex flex-wrap gap-1.5 shrink-0">
              {([
                { id: 'basic', ar: 'الأساسية والهدف', en: 'Core & Profit Target' },
                { id: 'live_addons', ar: 'إضافات التداول الحي', en: 'Live Add-ons' },
                { id: 'risk', ar: 'الحماية والمخاطر', en: 'Shields & Risk' },
                { id: 'backtest', ar: 'مختبر الباك تست', en: 'Backtest Lab' },
              ] as const).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setSettingsTab(tab.id)}
                  className={`px-3.5 py-2 rounded-xl text-xs font-bold transition-colors whitespace-nowrap ${
                    settingsTab === tab.id
                      ? 'bg-[#172A4A] text-white border border-sky-400/45'
                      : 'text-slate-400 hover:text-slate-200 border border-transparent'
                  }`}
                >
                  {isAr ? tab.ar : tab.en}
                </button>
              ))}
            </div>

            {/* Modal Body */}
            <div className="p-6 overflow-y-auto space-y-5 text-xs sm:text-sm flex-1">
              {settingsTab === 'basic' && (
                <>
                  {/* Strategy Presets Bar */}
                  <div className="rounded-2xl border border-[#1E314F] bg-[#081121] p-4 space-y-2.5">
                    <div className="flex items-center gap-1.5 text-xs font-bold text-slate-200">
                      <Sparkles className="w-4 h-4 text-[#F0B90B]" />
                      <span>{isAr ? 'قوالب سريعة جاهزة' : 'Quick Strategy Presets'}</span>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                      <button
                        type="button"
                        onClick={() => applyPresetToModalDrafts('conservative')}
                        className="px-3 py-2.5 rounded-xl border border-[#223657] bg-[#060C18] hover:border-sky-400/50 text-start transition-colors"
                      >
                        <div className="text-xs font-bold text-sky-300">
                          {isAr ? 'قنص محافظ (دقة عالية)' : 'Conservative Sniper'}
                        </div>
                        <div className="text-[11px] text-slate-400 mt-0.5">
                          {isAr ? 'تقييم +72 · هدف +1.5% · بدون وقف SL' : 'Score 72+ · TP 1.5% · Spot Hold'}
                        </div>
                      </button>
                      <button
                        type="button"
                        onClick={() => applyPresetToModalDrafts('balanced_scalp')}
                        className="px-3 py-2.5 rounded-xl border border-[#223657] bg-[#060C18] hover:border-emerald-400/50 text-start transition-colors"
                      >
                        <div className="text-xs font-bold text-emerald-300">
                          {isAr ? 'اسكالبينغ نشط (مقترح 70$)' : 'Active Scalp ($70 Preset)'}
                        </div>
                        <div className="text-[11px] text-slate-400 mt-0.5">
                          {isAr ? 'عتبة 63 · هدف +1.6% · تتبع القمة + بدون SL' : 'Score 63 · TP 1.6% · Trail + No SL'}
                        </div>
                      </button>
                      <button
                        type="button"
                        onClick={() => applyPresetToModalDrafts('explosion')}
                        className="px-3 py-2.5 rounded-xl border border-[#223657] bg-[#060C18] hover:border-amber-400/50 text-start transition-colors"
                      >
                        <div className="text-xs font-bold text-[#F0B90B]">
                          {isAr ? 'صيد الانفجارات' : 'High Momentum'}
                        </div>
                        <div className="text-[11px] text-slate-400 mt-0.5">
                          {isAr ? 'عتبة 66 · هدف +2.5% · تتبع القمة + تدوير' : 'Score 66 · TP 2.5% · Trail + Rotate'}
                        </div>
                      </button>
                    </div>
                  </div>

                  {/* Style & Sizing */}
                  <div className="rounded-2xl border border-[#1E314F] bg-[#081121] p-5 space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-bold text-white">{isAr ? 'نمط التشغيل ومبلغ الدخول' : 'Mode & Order Sizing'}</span>
                      <div className="flex items-center gap-1 p-1 rounded-xl border border-[#1C2E4B] bg-[#060C18]">
                        <button
                          type="button"
                          onClick={() => setScalpModeDraft(true)}
                          className={`px-3 py-1 rounded-lg text-xs font-bold ${
                            scalpModeDraft ? 'bg-emerald-500 text-[#04140E]' : 'text-slate-300'
                          }`}
                        >
                          {isAr ? 'اسكالبينغ سريع' : 'Scalping'}
                        </button>
                        <button
                          type="button"
                          onClick={() => setScalpModeDraft(false)}
                          className={`px-3 py-1 rounded-lg text-xs font-bold ${
                            !scalpModeDraft ? 'bg-emerald-500 text-[#04140E]' : 'text-slate-300'
                          }`}
                        >
                          {isAr ? 'تداول ذكي شامل' : 'Smart Auto'}
                        </button>
                      </div>
                    </div>

                    <div className="space-y-2">
                      <div className="flex items-center justify-between text-xs">
                        <span className="text-slate-300">{isAr ? 'مبلغ كل صفقة (USDT)' : 'Order Budget (USDT)'}</span>
                        <span className="font-mono font-bold text-emerald-400">${sizeUsdDraft}</span>
                      </div>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => setSizeUsdDraft((v) => Math.max(10, Number(v) - 25))}
                          className="p-2.5 rounded-xl border border-[#223657] bg-[#060C18] text-slate-300 hover:text-white"
                        >
                          <Minus className="w-4 h-4" />
                        </button>
                        <input
                          type="number"
                          min={10}
                          max={5000}
                          step={10}
                          value={sizeUsdDraft}
                          onChange={(e) => setSizeUsdDraft(Number(e.target.value))}
                          className="w-full rounded-xl border border-[#223657] bg-[#060C18] px-3 py-2 text-center font-mono text-base font-bold text-white"
                        />
                        <button
                          type="button"
                          onClick={() => setSizeUsdDraft((v) => Math.min(5000, Number(v) + 25))}
                          className="p-2.5 rounded-xl border border-[#223657] bg-[#060C18] text-slate-300 hover:text-white"
                        >
                          <Plus className="w-4 h-4" />
                        </button>
                      </div>
                      <div className="flex flex-wrap gap-1.5 pt-1">
                        {[25, 50, 69, 100, 250, 500].map((amt) => (
                          <button
                            key={amt}
                            type="button"
                            onClick={() => setSizeUsdDraft(amt)}
                            className={`px-3 py-1 rounded-lg border font-mono text-xs font-semibold ${
                              sizeUsdDraft === amt
                                ? 'border-emerald-400 bg-emerald-500/20 text-emerald-300'
                                : 'border-[#223657] bg-[#060C18] text-slate-300'
                            }`}
                          >
                            ${amt}
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>

                  {/* Targets & Score Threshold */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div className="rounded-2xl border border-[#1E314F] bg-[#081121] p-4 space-y-2.5">
                      <div className="text-xs font-bold text-white">
                        {isAr ? 'هدف الربح للتداول العادي (%)' : 'Standard Target Profit (%)'}
                      </div>
                      <input
                        type="number"
                        min={0.5}
                        max={20}
                        step={0.1}
                        value={targetPctDraft}
                        onChange={(e) => setTargetPctDraft(Number(e.target.value))}
                        className="w-full rounded-xl border border-[#223657] bg-[#060C18] px-3 py-2 font-mono text-base font-bold text-emerald-400 text-center"
                      />
                    </div>

                    <div className="rounded-2xl border border-[#1E314F] bg-[#081121] p-4 space-y-2.5">
                      <div className="text-xs font-bold text-white">
                        {isAr ? 'هدف الربح للاسكالبينغ السريع (%)' : 'Scalping Target Profit (%)'}
                      </div>
                      <input
                        type="number"
                        min={0.35}
                        max={20}
                        step={0.05}
                        value={scalpProfitDraft}
                        onChange={(e) => setScalpProfitDraft(Number(e.target.value))}
                        className="w-full rounded-xl border border-[#223657] bg-[#060C18] px-3 py-2 font-mono text-base font-bold text-emerald-400 text-center"
                      />
                    </div>

                    <div className="rounded-2xl border border-[#1E314F] bg-[#081121] p-4 space-y-2">
                      <div className="text-xs font-bold text-white">
                        {isAr ? 'أدنى تقييم دخول (55–95 · الأفضل 62–65)' : 'Min Strategy Score (55–95)'}
                      </div>
                      <input
                        type="number"
                        min={55}
                        max={95}
                        value={minScoreDraft}
                        onChange={(e) => setMinScoreDraft(Number(e.target.value))}
                        className="w-full rounded-xl border border-[#223657] bg-[#060C18] px-3 py-2 font-mono text-sm font-bold text-white text-center"
                      />
                    </div>

                    <div className="rounded-2xl border border-[#1E314F] bg-[#081121] p-4 space-y-2">
                      <div className="text-xs font-bold text-white">
                        {isAr ? 'أقصى عدد صفقات مفتوحة / تثبيت عملة' : 'Max Open Slots / Pin Symbol'}
                      </div>
                      <div className="grid grid-cols-2 gap-2">
                        <input
                          type="number"
                          min={1}
                          max={10}
                          value={maxOpenDraft}
                          onChange={(e) => setMaxOpenDraft(Number(e.target.value))}
                          className="w-full rounded-xl border border-[#223657] bg-[#060C18] px-3 py-2 font-mono text-sm font-bold text-white text-center"
                        />
                        <input
                          type="text"
                          placeholder={isAr ? 'تلقائي' : 'Auto'}
                          value={pinnedSymbolDraft}
                          onChange={(e) => setPinnedSymbolDraft(e.target.value.toUpperCase())}
                          className="w-full rounded-xl border border-[#223657] bg-[#060C18] px-3 py-2 font-mono text-sm text-white text-center"
                        />
                      </div>
                    </div>
                  </div>
                </>
              )}

              {settingsTab === 'live_addons' && (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {/* Independent Trend Pullback Scalper Add-on */}
                  <div className="rounded-2xl border border-[#1E314F] bg-[#081121] p-4 flex flex-wrap items-start justify-between gap-3 md:col-span-2">
                    <div className="space-y-1">
                      <div className="text-xs font-bold text-[#F0B90B]">
                        Trend Pullback Scalper ({isAr ? 'استراتيجية مستقلة' : 'Standalone Strategy'})
                      </div>
                      <p className="text-[11px] text-slate-400 leading-relaxed">
                        {isAr
                          ? 'تفعيلها يطبق شروط Trend Pullback (5m/15m + EMA/VWAP + صفقة واحدة + بدون DCA + هدف 1% أو 2%)، وإلغاؤها يرجع للتداول السابق فوراً.'
                          : 'When enabled, runs standalone Trend Pullback rules (5m/15m EMA/VWAP, 1 position, DCA off, 1% or 2% target). Disabling reverts cleanly.'}
                      </p>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <div className="inline-flex rounded-lg border border-[#1E2D47] bg-[#0B1220] p-0.5">
                        {([1, 2] as const).map((pct) => (
                          <button
                            key={pct}
                            type="button"
                            onClick={() => setTrendPullbackTargetDraft(pct)}
                            className={`px-2.5 py-1 rounded-md font-mono text-[11px] font-bold ${
                              trendPullbackTargetDraft === pct
                                ? 'bg-[#F0B90B] text-[#04140E]'
                                : 'text-slate-400'
                            }`}
                          >
                            +{pct}%
                          </button>
                        ))}
                      </div>
                      <button
                        type="button"
                        onClick={() => setTrendPullbackDraft((v) => !v)}
                        className={`px-3 py-1.5 rounded-lg text-xs font-bold ${
                          trendPullbackDraft ? 'bg-emerald-500 text-[#04140E]' : 'bg-[#162235] text-slate-300'
                        }`}
                      >
                        {trendPullbackDraft ? (isAr ? 'مفعّل' : 'ON') : isAr ? 'معطّل' : 'OFF'}
                      </button>
                    </div>
                  </div>

                  {/* Early Momentum Pre-Entry */}
                  <div className="rounded-2xl border border-[#1E314F] bg-[#081121] p-4 flex items-start justify-between gap-3 md:col-span-2">
                    <div className="space-y-1">
                      <div className="text-xs font-bold text-sky-300">
                        {isAr ? '0. الدخول المبكر قبل الهدف عند تأكد الصعود' : '0. Confirmed-Momentum Early Entry'}
                      </div>
                      <p className="text-[11px] text-slate-400 leading-relaxed">
                        {isAr
                          ? 'عند تأكد سيولة الشراء (≥53%) وتوافق الاستراتيجيات ووجود مدى صعود كافٍ، يدخل البوت مبكراً حتى +1.25% فوق المرتكز بدلاً من فوات موجة الصعود.'
                          : 'Enters confirmed bullish momentum up to +1.25% above anchor (Taker Buy ≥53%, Vol ≥1.25x, RSI <66) without chasing extended pumps.'}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setEarlyMomentumDraft((v) => !v)}
                      className={`px-3 py-1.5 rounded-lg text-xs font-bold shrink-0 ${
                        earlyMomentumDraft ? 'bg-emerald-500 text-[#04140E]' : 'bg-[#162235] text-slate-300'
                      }`}
                    >
                      {earlyMomentumDraft ? (isAr ? 'مفعّل' : 'ON') : isAr ? 'انتظار فقط' : 'Pullback Only'}
                    </button>
                  </div>

                  {/* Telegram & Intel Bridge Priority */}
                  <div className="rounded-2xl border border-[#1E314F] bg-[#081121] p-4 flex items-start justify-between gap-3">
                    <div className="space-y-1">
                      <div className="text-xs font-bold text-[#F0B90B]">
                        {isAr ? '1. جسر تليجرام ومراكز الذكاء الموثقة' : '1. Verified Telegram & Intel Priority'}
                      </div>
                      <p className="text-[11px] text-slate-400 leading-relaxed">
                        {isAr
                          ? 'يمنح الأولوية الفورية لإشارات التليجرام المنشورة ومراكز الذكاء فور صدورها مع فحص السيولة.'
                          : 'Prioritizes verified Telegram & Intelligence signals immediately after safety checks.'}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setPrioritizeVerifiedDraft((v) => !v)}
                      className={`px-3 py-1.5 rounded-lg text-xs font-bold shrink-0 ${
                        prioritizeVerifiedDraft ? 'bg-emerald-500 text-[#04140E]' : 'bg-[#162235] text-slate-300'
                      }`}
                    >
                      {prioritizeVerifiedDraft ? (isAr ? 'مفعّل' : 'ON') : isAr ? 'معطّل' : 'OFF'}
                    </button>
                  </div>

                  {/* Enforce Configured Profit % */}
                  <div className="rounded-2xl border border-[#1E314F] bg-[#081121] p-4 flex items-start justify-between gap-3">
                    <div className="space-y-1">
                      <div className="text-xs font-bold text-emerald-300">
                        {isAr ? '2. إلزام نسبة الربح المحددة (+الرسوم)' : '2. Strict Target Profit Enforcement'}
                      </div>
                      <p className="text-[11px] text-slate-400 leading-relaxed">
                        {isAr
                          ? 'كل صفقات تليجرام ومراكز الذكاء تدخل بهدف البيع المحسوب على نسبتك الصافية تماماً.'
                          : 'Forces every verified signal entry to place TP1 at your exact net % + round-trip fees.'}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        const next = !enforceTargetDraft;
                        setEnforceTargetDraft(next);
                        if (next) setTargetModeDraft('percentage');
                      }}
                      className={`px-3 py-1.5 rounded-lg text-xs font-bold shrink-0 ${
                        enforceTargetDraft ? 'bg-emerald-500 text-[#04140E]' : 'bg-[#162235] text-slate-300'
                      }`}
                    >
                      {enforceTargetDraft ? (isAr ? 'مُلزَم' : 'ON') : isAr ? 'فني مرن' : 'OFF'}
                    </button>
                  </div>

                  {/* Maker-First Entry Chase */}
                  <div className="rounded-2xl border border-[#1E314F] bg-[#081121] p-4 flex items-start justify-between gap-3">
                    <div className="space-y-1">
                      <div className="text-xs font-bold text-white">
                        {isAr ? '3. الشراء المعلق الذكي (Maker Entry Chase)' : '3. Maker-First Limit Buy'}
                      </div>
                      <p className="text-[11px] text-slate-400 leading-relaxed">
                        {isAr
                          ? 'يحاول الشراء عند أفضل عرض شراء (Bid) لتخفيض عمولة الدخول والانزلاق قبل استكمال Market.'
                          : 'Posts LIMIT BUY on top Bid first to cut entry fees, then fills remainder via Market.'}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setMakerEntryChaseDraft((v) => !v)}
                      className={`px-3 py-1.5 rounded-lg text-xs font-bold shrink-0 ${
                        makerEntryChaseDraft ? 'bg-emerald-500 text-[#04140E]' : 'bg-[#162235] text-slate-300'
                      }`}
                    >
                      {makerEntryChaseDraft ? (isAr ? 'مفعّل' : 'ON') : isAr ? 'معطّل' : 'OFF'}
                    </button>
                  </div>

                  {/* Dynamic Sizing */}
                  <div className="rounded-2xl border border-[#1E314F] bg-[#081121] p-4 flex items-start justify-between gap-3">
                    <div className="space-y-1">
                      <div className="text-xs font-bold text-white">
                        {isAr ? '4. تعديل الحجم حسب القوة والتذبذب' : '4. Confidence/ATR Dynamic Sizing'}
                      </div>
                      <p className="text-[11px] text-slate-400 leading-relaxed">
                        {isAr
                          ? 'يعزز حجم الصفقة (1.25×) للفرص النخبوية الهادئة ويخففها (0.75×) وقت التذبذب العالي ضمن السقف الأقصى.'
                          : 'Scales budget within [10, maxSingleOrder] using confluence score & ATR stability.'}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setDynamicSizingDraft((v) => !v)}
                      className={`px-3 py-1.5 rounded-lg text-xs font-bold shrink-0 ${
                        dynamicSizingDraft ? 'bg-emerald-500 text-[#04140E]' : 'bg-[#162235] text-slate-300'
                      }`}
                    >
                      {dynamicSizingDraft ? (isAr ? 'مفعّل' : 'ON') : isAr ? 'ثابت' : 'OFF'}
                    </button>
                  </div>

                  {/* Maker Limit Exit */}
                  <div className="rounded-2xl border border-[#1E314F] bg-[#081121] p-4 flex items-start justify-between gap-3">
                    <div className="space-y-1">
                      <div className="text-xs font-bold text-white">
                        {isAr ? '5. تعليق أمر بيع الهدف فور الدخول' : '5. Immediate Maker Limit Sell'}
                      </div>
                      <p className="text-[11px] text-slate-400 leading-relaxed">
                        {isAr
                          ? 'يضع أمر LIMIT SELL مباشرة على منصة Binance فور الشراء لالتقاط الصعود السريع.'
                          : 'Places GTC LIMIT SELL immediately after fill to capture wicks.'}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setMakerExitDraft((v) => !v)}
                      className={`px-3 py-1.5 rounded-lg text-xs font-bold shrink-0 ${
                        makerExitDraft ? 'bg-emerald-500 text-[#04140E]' : 'bg-[#162235] text-slate-300'
                      }`}
                    >
                      {makerExitDraft ? (isAr ? 'مفعّل' : 'ON') : isAr ? 'معطّل' : 'OFF'}
                    </button>
                  </div>

                  {/* Stagnant Capital Rotation & Trailing TP */}
                  <div className="rounded-2xl border border-[#1E314F] bg-[#081121] p-4 space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-bold text-white">
                        {isAr ? '6. تدوير السيولة الراكدة وجني الأرباح المتتبع' : '6. Stagnant Exit & Trailing TP'}
                      </span>
                      <button
                        type="button"
                        onClick={() => setTrailingTpDraft((v) => !v)}
                        className={`px-2.5 py-1 rounded-lg text-[11px] font-bold ${
                          trailingTpDraft ? 'bg-emerald-500 text-[#04140E]' : 'bg-[#162235] text-slate-300'
                        }`}
                      >
                        {trailingTpDraft ? (isAr ? 'تتبع مفعّل' : 'Trail ON') : isAr ? 'تتبع معطّل' : 'Trail OFF'}
                      </button>
                    </div>
                    <div className="grid grid-cols-2 gap-2 text-xs">
                      <label className="space-y-1 text-slate-400">
                        <span>{isAr ? 'تدوير بعد (دقيقة، 0=لا)' : 'Stagnant Mins (0=off)'}</span>
                        <input
                          type="number"
                          min={0}
                          max={720}
                          value={stagnantMinsDraft}
                          onChange={(e) => setStagnantMinsDraft(Number(e.target.value))}
                          className="w-full rounded-lg border border-[#24344D] bg-[#0B1220] px-2.5 py-1.5 font-mono text-white text-center"
                        />
                      </label>
                      <label className="space-y-1 text-slate-400">
                        <span>{isAr ? 'ارتداد التتبع %' : 'Trailing Pullback %'}</span>
                        <input
                          type="number"
                          min={0.15}
                          max={5}
                          step={0.05}
                          value={trailingPullbackDraft}
                          onChange={(e) => setTrailingPullbackDraft(Number(e.target.value))}
                          className="w-full rounded-lg border border-[#24344D] bg-[#0B1220] px-2.5 py-1.5 font-mono text-white text-center"
                        />
                      </label>
                    </div>
                  </div>
                </div>
              )}

              {settingsTab === 'risk' && (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {/* Daily Loss & Daily Profit Lock */}
                  <div className="rounded-2xl border border-[#1E314F] bg-[#081121] p-4 space-y-3">
                    <div className="text-xs font-bold text-white flex items-center gap-1.5">
                      <Shield className="w-4 h-4 text-emerald-400" />
                      <span>{isAr ? 'أهداف وحماية الحساب اليومية ($)' : 'Daily Profit Lock & Loss Cap ($)'}</span>
                    </div>
                    <div className="grid grid-cols-2 gap-2.5 text-xs">
                      <label className="space-y-1 text-slate-400">
                        <span>{isAr ? 'قفل الربح اليومي ($)' : 'Daily Profit Lock ($)'}</span>
                        <input
                          type="number"
                          min={0}
                          max={50000}
                          step={5}
                          value={dailyProfitTargetDraft}
                          onChange={(e) => setDailyProfitTargetDraft(Number(e.target.value))}
                          className="w-full rounded-lg border border-[#24344D] bg-[#0B1220] px-2.5 py-1.5 font-mono text-emerald-300 font-bold text-center"
                        />
                      </label>
                      <label className="space-y-1 text-slate-400">
                        <span>{isAr ? 'حد الخسارة اليومي ($)' : 'Daily Loss Cap ($)'}</span>
                        <input
                          type="number"
                          min={5}
                          max={5000}
                          step={5}
                          value={dailyLossDraft}
                          onChange={(e) => setDailyLossDraft(Number(e.target.value))}
                          className="w-full rounded-lg border border-[#24344D] bg-[#0B1220] px-2.5 py-1.5 font-mono text-rose-300 font-bold text-center"
                        />
                      </label>
                    </div>
                  </div>

                  {/* Consecutive Loss Guard & Order Cap */}
                  <div className="rounded-2xl border border-[#1E314F] bg-[#081121] p-4 space-y-3">
                    <div className="text-xs font-bold text-white">
                      {isAr ? 'حارس التتابع وسقف الطلب ($)' : 'Consecutive Loss Guard & Order Cap'}
                    </div>
                    <div className="grid grid-cols-3 gap-2 text-xs">
                      <label className="space-y-1 text-slate-400">
                        <span>{isAr ? 'خسائر متتالية' : 'Max Losses'}</span>
                        <input
                          type="number"
                          min={0}
                          max={10}
                          value={maxConsecLossDraft}
                          onChange={(e) => setMaxConsecLossDraft(Number(e.target.value))}
                          className="w-full rounded-lg border border-[#24344D] bg-[#0B1220] px-2 py-1.5 font-mono text-white text-center"
                        />
                      </label>
                      <label className="space-y-1 text-slate-400">
                        <span>{isAr ? 'تهدئة (د)' : 'Cooldown (m)'}</span>
                        <input
                          type="number"
                          min={0}
                          max={120}
                          value={lossCooldownDraft}
                          onChange={(e) => setLossCooldownDraft(Number(e.target.value))}
                          className="w-full rounded-lg border border-[#24344D] bg-[#0B1220] px-2 py-1.5 font-mono text-white text-center"
                        />
                      </label>
                      <label className="space-y-1 text-slate-400">
                        <span>{isAr ? 'أقصى صفقة $' : 'Max Order $'}</span>
                        <input
                          type="number"
                          min={10}
                          max={5000}
                          value={maxSingleOrderDraft}
                          onChange={(e) => setMaxSingleOrderDraft(Number(e.target.value))}
                          className="w-full rounded-lg border border-[#24344D] bg-[#0B1220] px-2 py-1.5 font-mono text-white text-center"
                        />
                      </label>
                    </div>
                  </div>

                  {/* Smart DCA */}
                  <div className="rounded-2xl border border-[#1E314F] bg-[#081121] p-4 space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-bold text-white">
                        {isAr ? 'التعزيز الذكي عند الارتداد (Smart DCA)' : 'Smart Conditional DCA'}
                      </span>
                      <button
                        type="button"
                        onClick={() => setSmartDcaEnabledDraft((v) => !v)}
                        className={`px-3 py-1 rounded-lg text-xs font-bold ${
                          smartDcaEnabledDraft ? 'bg-emerald-500 text-[#04140E]' : 'bg-[#162235] text-slate-300'
                        }`}
                      >
                        {smartDcaEnabledDraft ? (isAr ? 'مفعّل' : 'ON') : isAr ? 'معطّل' : 'OFF'}
                      </button>
                    </div>
                    <div className="grid grid-cols-2 gap-2 text-xs">
                      <label className="space-y-1 text-slate-400">
                        <span>{isAr ? 'هبوط التفعيل %' : 'Trigger Drop %'}</span>
                        <input
                          type="number"
                          min={2}
                          max={25}
                          step={0.5}
                          value={dcaTriggerDraft}
                          onChange={(e) => setDcaTriggerDraft(Number(e.target.value))}
                          className="w-full rounded-lg border border-[#24344D] bg-[#0B1220] px-2.5 py-1.5 font-mono text-white text-center"
                        />
                      </label>
                      <label className="space-y-1 text-slate-400">
                        <span>{isAr ? 'أقصى عدد تعزيزات' : 'Max Adds'}</span>
                        <input
                          type="number"
                          min={0}
                          max={3}
                          value={dcaMaxAddsDraft}
                          onChange={(e) => setDcaMaxAddsDraft(Number(e.target.value))}
                          className="w-full rounded-lg border border-[#24344D] bg-[#0B1220] px-2.5 py-1.5 font-mono text-white text-center"
                        />
                      </label>
                    </div>
                  </div>

                  {/* Spot Hold (No Stop-Loss) & Filter Shields */}
                  <div className="rounded-2xl border border-[#1E314F] bg-[#081121] p-4 space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-bold text-white">
                        {isAr ? 'الحماية بدون وقف خسارة ودروع الفلترة' : 'Spot Hold (No Stop-Loss) & Shields'}
                      </span>
                      <span className="text-[11px] font-bold text-emerald-400">
                        {isAr ? 'وقف الخسارة محذوف آلياً' : 'Stop-Loss Disabled'}
                      </span>
                    </div>

                    <p className="text-[11px] text-slate-400 leading-relaxed">
                      {isAr
                        ? 'تم إلغاء وقف الخسارة من التداول الآلي والاسكالبينغ نهائياً؛ تخرج الصفقات بالهدف المحدد أو التعزيز الذكي (Smart DCA).'
                        : 'Stop-Loss is permanently removed from Auto-Trading & Scalping. Positions rely on Profit Targets & Smart DCA.'}
                    </p>

                    <div className="flex flex-wrap gap-2 pt-1 text-[11px]">
                      <button
                        type="button"
                        onClick={() => setOrderbookGuardDraft((v) => !v)}
                        className={`px-2.5 py-1 rounded-lg border font-semibold ${
                          orderbookGuardDraft
                            ? 'border-emerald-400/40 bg-emerald-500/15 text-emerald-300'
                            : 'border-[#24344D] text-slate-400'
                        }`}
                      >
                        {isAr ? 'حارس السيولة L2' : 'Orderbook Guard'}: {orderbookGuardDraft ? 'ON' : 'OFF'}
                      </button>
                      <button
                        type="button"
                        onClick={() => setBtcGuardDraft((v) => !v)}
                        className={`px-2.5 py-1 rounded-lg border font-semibold ${
                          btcGuardDraft
                            ? 'border-emerald-400/40 bg-emerald-500/15 text-emerald-300'
                            : 'border-[#24344D] text-slate-400'
                        }`}
                      >
                        {isAr ? 'درع BTC' : 'BTC Guard'}: {btcGuardDraft ? 'ON' : 'OFF'}
                      </button>
                      <button
                        type="button"
                        onClick={() => setRotationDraft((v) => !v)}
                        className={`px-2.5 py-1 rounded-lg border font-semibold ${
                          rotationDraft
                            ? 'border-sky-400/40 bg-sky-500/15 text-sky-300'
                            : 'border-[#24344D] text-slate-400'
                        }`}
                      >
                        {isAr ? 'تدوير الأرباح' : 'Smart Rotation'}: {rotationDraft ? 'ON' : 'OFF'}
                      </button>
                    </div>

                    {!isLiveMode && (
                      <div className="pt-2 border-t border-[#162540] flex flex-wrap items-center justify-between gap-2 text-xs">
                        {!confirmReset ? (
                          <button
                            type="button"
                            onClick={() => setConfirmReset(true)}
                            className="inline-flex items-center gap-1 text-slate-400 hover:text-rose-300"
                          >
                            <RotateCcw className="w-3.5 h-3.5" />
                            <span>{isAr ? 'تصفير / ضبط رصيد المحاكاة' : 'Reset Paper Balance'}</span>
                          </button>
                        ) : (
                          <div className="flex flex-wrap items-center gap-2 w-full">
                            {[70, 100, 500, 1000].map((bal) => (
                              <button
                                key={bal}
                                type="button"
                                onClick={() => setResetBalanceDraft(bal)}
                                className={`px-2 py-1 rounded border font-mono text-[11px] ${
                                  resetBalanceDraft === bal
                                    ? 'border-emerald-400 bg-emerald-500/20 text-emerald-300'
                                    : 'border-[#24344D] text-slate-300'
                                }`}
                              >
                                ${bal}
                              </button>
                            ))}
                            <button
                              type="button"
                              onClick={async () => {
                                setConfirmReset(false);
                                await onResetPortfolio(resetBalanceDraft);
                              }}
                              className="px-2.5 py-1 rounded bg-rose-500 text-white text-xs font-bold"
                            >
                              {isAr ? `تصفير إلى $${resetBalanceDraft}` : `Confirm $${resetBalanceDraft}`}
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmReset(false)}
                              className="px-2.5 py-1 rounded border border-[#24344D] text-slate-300 text-xs"
                            >
                              {isAr ? 'إلغاء' : 'Cancel'}
                            </button>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              )}

              {settingsTab === 'backtest' && (
                <div className="space-y-4">
                  <div className="grid grid-cols-1 sm:grid-cols-[1fr_140px_auto] gap-3">
                    <label className="space-y-1 text-xs text-slate-400">
                      <span>{isAr ? 'العملة (Spot)' : 'Pair (Spot)'}</span>
                      <input
                        value={labSymbol}
                        onChange={(e) => setLabSymbol(e.target.value.toUpperCase())}
                        maxLength={20}
                        className="w-full rounded-xl border border-[#223657] bg-[#0B1220] px-3 py-2 font-mono text-sm text-white"
                        placeholder="BTCUSDT"
                      />
                    </label>
                    <label className="space-y-1 text-xs text-slate-400">
                      <span>{isAr ? 'الفريم' : 'Timeframe'}</span>
                      <select
                        value={labTimeframe}
                        onChange={(e) => setLabTimeframe(e.target.value)}
                        className="w-full rounded-xl border border-[#223657] bg-[#0B1220] px-3 py-2 text-sm text-white"
                      >
                        <option value="all">{isAr ? 'كل الفريمات' : 'All TFs'}</option>
                        {['3m', '5m', '15m'].map((tf) => (
                          <option key={tf} value={tf}>
                            {tf}
                          </option>
                        ))}
                      </select>
                    </label>
                    <div className="flex items-end">
                      <button
                        type="button"
                        onClick={runStrategyLab}
                        disabled={labLoading}
                        className="w-full rounded-xl bg-emerald-500 px-4 py-2 text-sm font-bold text-[#04140E] hover:bg-emerald-400 disabled:opacity-60"
                      >
                        {labLoading ? (isAr ? 'جارٍ الاختبار...' : 'Running...') : isAr ? 'تشغيل الباك تست' : 'Run Test'}
                      </button>
                    </div>
                  </div>
                  {labError && <p className="text-xs text-rose-300">{labError}</p>}
                  {labResult?.runs && (
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                      {labResult.runs
                        .filter((run: any) => labTimeframe === 'all' || run.timeframe === labTimeframe)
                        .map((run: any) => {
                          const netProfit = Number(run.summary.netProfitPct ?? run.summary.avgNetMovePct ?? 0);
                          return (
                            <div key={run.id} className="rounded-xl border border-[#182640] bg-[#0B1220] p-3.5 space-y-1.5">
                              <div className="flex items-center justify-between gap-2 text-xs font-bold">
                                <span className="text-white">
                                  {run.labelAr} · <span className="font-mono text-sky-300">{run.timeframe}</span>
                                </span>
                                <span className={`font-mono tabular-nums ${netProfit >= 0 ? 'text-emerald-400' : 'text-rose-400'}`}>
                                  {netProfit >= 0 ? '+' : ''}
                                  {netProfit.toFixed(2)}%
                                </span>
                              </div>
                              <div className="flex items-center justify-between text-[11px] font-mono tabular-nums text-slate-400">
                                <span>Win {Number(run.summary.winRateAfterFeesPct ?? 0).toFixed(0)}%</span>
                                <span>PF {Number(run.summary.profitFactor ?? 0).toFixed(2)}</span>
                                <span>{run.summary.signalCount} {isAr ? 'صفقة' : 'trades'}</span>
                              </div>
                            </div>
                          );
                        })}
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Modal Footer */}
            <div className="px-6 py-4 border-t border-[#1E3356] bg-[#070E1C] flex items-center justify-between gap-3 shrink-0">
              <div className="text-[11px] text-slate-400 truncate">
                {isAr
                  ? `العائد الصافي المطلوب: +${(scalpModeDraft ? scalpProfitDraft : targetPctDraft).toFixed(2)}% بعد خصم الرسوم (${roundTripFeePct}%)`
                  : `Target Net: +${(scalpModeDraft ? scalpProfitDraft : targetPctDraft).toFixed(2)}% + fees (${roundTripFeePct}%)`}
              </div>
              <div className="flex items-center gap-2.5 shrink-0">
                <button
                  type="button"
                  onClick={() => setSettingsTab(null)}
                  className="px-4 py-2 rounded-xl border border-[#22385D] text-xs font-semibold text-slate-300 hover:text-white"
                >
                  {isAr ? 'إلغاء' : 'Cancel'}
                </button>
                <button
                  type="button"
                  disabled={saving}
                  onClick={handleSaveAllModalSettings}
                  className="px-5 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-xs font-bold text-[#04140E] shadow-lg transition-colors disabled:opacity-60"
                >
                  {saving ? (isAr ? 'جاري الحفظ...' : 'Saving...') : isAr ? 'حفظ وتطبيق الكل' : 'Save & Apply All'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
