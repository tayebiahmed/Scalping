import {
  Activity,
  ArrowUpRight,
  Award,
  BarChart3,
  Bot,
  ChevronDown,
  ChevronUp,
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
  Square,
  Target,
  TrendingUp,
  Zap,
} from 'lucide-react';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { safeFetchJson } from '../engine/binanceClient.ts';
import { isPaperPositionOpen } from '../engine/paperTrading.ts';
import {
  evaluateQueuedAutoOpportunities,
  extractMonitoredAutoWatchlist,
  extractTopStrategyOpportunities,
  normalizeUsdtSymbol,
  validateAutoTradingBalanceGate,
  type AutoOpportunityFilterSummary,
  type AutoScannerStage,
} from '../engine/scalpingAuto.ts';
import type {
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

export interface PaperAutoTradingStatus {
  enabled: boolean;
  executionMode?: PaperExecutionMode;
  dailyLossUsd?: number;
  dailyLossLimitUsd?: number;
  dailyLossTriggered?: boolean;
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
      return { label: isAr ? 'إغلاق يدوي' : 'Manual Close', cls: 'text-slate-300' };
  }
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

const CenteredProfitLossCard: React.FC<{
  totalPnlPct: number;
  totalPnlUsd: number;
  winRatePct: number;
  wins: number;
  losses: number;
  activeProgressPct?: number;
  activeTargetUsd?: number;
  isLiveMode: boolean;
  isAr: boolean;
}> = ({
  totalPnlPct,
  totalPnlUsd,
  winRatePct,
  wins,
  losses,
  activeProgressPct = 48,
  activeTargetUsd = 2.5,
  isLiveMode,
  isAr,
}) => {
  const isPositive = totalPnlUsd >= 0;
  return (
    <div className="flex flex-col items-center justify-center p-6 sm:p-8 text-center space-y-5">
      <div className="relative w-32 h-32 sm:w-36 sm:h-36 rounded-full bg-gradient-to-br from-emerald-500/25 via-sky-500/15 to-transparent border-2 border-emerald-400/40 flex flex-col items-center justify-center shadow-2xl shadow-emerald-500/15">
        <TrendingUp className={`w-8 h-8 ${isPositive ? 'text-emerald-400' : 'text-rose-400'} mb-1`} />
        <div
          className={`font-mono text-2xl sm:text-3xl font-extrabold tabular-nums tracking-tight ${
            isPositive ? 'text-emerald-400' : 'text-rose-400'
          }`}
        >
          {totalPnlPct >= 0 ? '+' : ''}
          {totalPnlPct.toFixed(2)}%
        </div>
        <div className="text-[10px] font-mono text-slate-400">
          {isAr ? 'عائد الصفقة الحالية' : 'Live Return'}
        </div>
      </div>

      <div className="space-y-1">
        <span className="text-xs font-semibold uppercase tracking-wider text-slate-400">
          {isAr ? 'صافي العائد وربح الصفقات الحية' : 'Net Live Portfolio PnL'}
        </span>
        <div
          className={`font-mono text-3xl font-extrabold tabular-nums ${
            isPositive ? 'text-emerald-300' : 'text-rose-300'
          }`}
        >
          {totalPnlUsd >= 0 ? '+' : '−'}${Math.abs(totalPnlUsd).toFixed(2)}
        </div>
      </div>

      {/* Large Advanced Progress Bar */}
      <div className="w-full max-w-md space-y-2 pt-2">
        <div className="flex items-center justify-between text-xs font-mono tabular-nums text-slate-300">
          <span className="text-slate-400">{isAr ? 'التقدم نحو الهدف (% / $)' : 'Progress to Target'}</span>
          <span className="text-emerald-400 font-bold">
            {activeProgressPct}% · +${activeTargetUsd.toFixed(2)}
          </span>
        </div>
        <div className="h-3.5 w-full rounded-full bg-[#122036] overflow-hidden p-0.5 border border-emerald-400/30">
          <div
            className="h-full rounded-full bg-gradient-to-r from-emerald-500 via-sky-400 to-emerald-400 transition-all duration-500 shadow-lg shadow-emerald-500/30"
            style={{ width: `${Math.max(6, Math.min(100, activeProgressPct))}%` }}
          />
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-center gap-3 pt-3 border-t border-[#182640] w-full max-w-xs text-xs font-mono tabular-nums text-slate-300">
        <span className="text-emerald-400 font-semibold">
          {isAr ? 'رابحة' : 'Wins'}: {wins}
        </span>
        <span className="text-slate-600" aria-hidden="true">·</span>
        <span className="text-rose-400 font-semibold">
          {isAr ? 'خاسرة' : 'Losses'}: {losses}
        </span>
        <span className="text-slate-600" aria-hidden="true">·</span>
        <span className="text-sky-300 font-semibold">
          {winRatePct.toFixed(0)}% {isAr ? 'نجاح' : 'Win'}
        </span>
      </div>
    </div>
  );
};

export const PaperPortfolioView: React.FC<PaperPortfolioViewProps> = ({
  portfolio,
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
  const isAr = lang === 'ar';

  const [sizeUsdDraft, setSizeUsdDraft] = useState<number>(portfolio.config.positionSizeUsd ?? 100);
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
  const [minScoreDraft, setMinScoreDraft] = useState<number>(portfolio.config.minEntryScore ?? 72);
  const [maxOpenDraft, setMaxOpenDraft] = useState<number>(portfolio.config.maxOpenPositions ?? 1);
  const [dailyLossDraft, setDailyLossDraft] = useState<number>(
    portfolio.config.dailyLossLimitUsd ?? 50
  );
  const [stopLossPctDraft, setStopLossPctDraft] = useState<number>(
    portfolio.config.stopLossPct ?? 1.5
  );

  const [saving, setSaving] = useState(false);
  const [openingSymbol, setOpeningSymbol] = useState<string | null>(null);
  const [closingId, setClosingId] = useState<string | null>(null);
  const [scanningNow, setScanningNow] = useState(false);
  const [actionBanner, setActionBanner] = useState<{
    tone: 'emerald' | 'rose' | 'amber';
    text: string;
  } | null>(null);

  const [showApiKeys, setShowApiKeys] = useState(false);
  const [showAdvancedSettings, setShowAdvancedSettings] = useState(false);
  const [confirmReset, setConfirmReset] = useState(false);
  const [showLabDrawer, setShowLabDrawer] = useState(false);
  const [showAllHistory, setShowAllHistory] = useState(false);
  const [historyFilter, setHistoryFilter] = useState<'all' | 'live' | 'scalping' | 'paper'>('all');

  const [labSymbol, setLabSymbol] = useState('BTCUSDT');
  const [labTimeframe, setLabTimeframe] = useState('all');
  const [labLoading, setLabLoading] = useState(false);
  const [labError, setLabError] = useState('');
  const [labResult, setLabResult] = useState<any>(null);

  // Settings popup modal state
  const [activeSettingModal, setActiveSettingModal] = useState<
    'size' | 'target' | 'scalp' | 'sl' | 'dca' | 'advanced' | null
  >(null);

  useEffect(() => {
    setSizeUsdDraft(portfolio.config.positionSizeUsd ?? 100);
    setTargetPctDraft(portfolio.config.targetProfitPct ?? 2);
    setScalpProfitDraft(portfolio.config.pinnedScalpProfitPct ?? 1.2);
    setPinnedSymbolDraft(portfolio.config.pinnedScalpSymbol || '');
    setTrailingPullbackDraft(portfolio.config.trailingTakeProfitPullbackPct ?? 0.45);
    setDcaTriggerDraft(portfolio.config.smartDcaTriggerPct ?? 5);
    setDcaMaxAddsDraft(portfolio.config.smartDcaMaxAdds ?? 1);
    setMinScoreDraft(portfolio.config.minEntryScore ?? 72);
    setMaxOpenDraft(portfolio.config.maxOpenPositions ?? 1);
    setDailyLossDraft(portfolio.config.dailyLossLimitUsd ?? 50);
    setStopLossPctDraft(portfolio.config.stopLossPct ?? 1.5);
  }, [portfolio.config]);

  const executionMode: PaperExecutionMode =
    portfolio.config.executionMode === 'live_binance' ? 'live_binance' : 'paper';
  const isLiveMode = executionMode === 'live_binance';
  const isScalpMode = Boolean(portfolio.config.pinnedScalpEnabled);
  const targetMode: 'technical' | 'percentage' =
    portfolio.config.targetMode ?? (portfolio.config.useAdaptiveTargets === false ? 'percentage' : 'technical');
  const stopLossEnabled = Boolean(portfolio.config.stopLossEnabled);
  const useMakerLimitExit = portfolio.config.useMakerLimitExit !== false;
  const trailingTakeProfitEnabled = Boolean(portfolio.config.trailingTakeProfitEnabled);
  const smartDcaEnabled = portfolio.config.smartDcaEnabled !== false;
  const preExecOrderbookGuardEnabled = portfolio.config.preExecOrderbookGuardEnabled !== false;
  const respectBtcGuard = portfolio.config.respectBtcGuard !== false;
  const intelligentRotationEnabled = Boolean(portfolio.config.intelligentRotationEnabled);
  const currentMode: PaperAutoStrategyMode =
    portfolio.config.autoStrategyMode || autoTradingStatus?.autoStrategyMode || 'smart_confluence';
  const currentMinScore = portfolio.config.minEntryScore ?? autoTradingStatus?.minEntryScore ?? 72;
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
    : filteredClosedPositions.slice(0, 6);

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
              limit: 8,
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

  // Active automated strategies summary from scanResults
  const strategyEngines = useMemo(() => {
    const confluenceCount = scanResults.filter((r) => (r.ignition?.alignedStrategiesCount ?? 0) >= 3).length;
    const preExpCount = scanResults.filter((r) => (r.preExplosion?.preExplosionScore ?? 0) >= 65).length;
    const breakoutCount = scanResults.filter((r) => r.breakout.score >= 68).length;
    const momentumCount = scanResults.filter((r) => r.momentum.score >= 68).length;
    const scalpExpCount = scanResults.filter((r) => (r.scalpingExplosion?.score ?? 0) >= 65).length;
    const earlyCount = scanResults.filter((r) => r.earlyDetection.score >= 68).length;

    return [
      {
        id: 'confluence',
        icon: Crown,
        iconCls: 'text-amber-300',
        wellCls: 'bg-amber-500/15 border-amber-500/30',
        titleEn: 'Smart Confluence',
        titleAr: 'إجماع الاستراتيجيات',
        matches: confluenceCount,
      },
      {
        id: 'pre_explosion',
        icon: Rocket,
        iconCls: 'text-emerald-300',
        wellCls: 'bg-emerald-500/15 border-emerald-500/30',
        titleEn: 'Pre-Explosion Radar',
        titleAr: 'رادار ما قبل الانفجار',
        matches: preExpCount,
      },
      {
        id: 'breakout',
        icon: Flame,
        iconCls: 'text-sky-300',
        wellCls: 'bg-sky-500/15 border-sky-500/30',
        titleEn: 'Breakout Confirmation',
        titleAr: 'اختراقات مؤكدة',
        matches: breakoutCount,
      },
      {
        id: 'momentum',
        icon: TrendingUp,
        iconCls: 'text-emerald-400',
        wellCls: 'bg-emerald-500/15 border-emerald-500/30',
        titleEn: 'Momentum Flow',
        titleAr: 'زخم السيولة والشراء',
        matches: momentumCount,
      },
      {
        id: 'scalp_explosion',
        icon: Zap,
        iconCls: 'text-[#F0B90B]',
        wellCls: 'bg-[#F0B90B]/15 border-[#F0B90B]/35',
        titleEn: 'Scalping Explosion',
        titleAr: 'انفجارات اسكالبينغ سريعة',
        matches: scalpExpCount,
      },
      {
        id: 'early_detection',
        icon: Eye,
        iconCls: 'text-cyan-300',
        wellCls: 'bg-cyan-500/15 border-cyan-500/30',
        titleEn: 'Early Accumulation',
        titleAr: 'تجميع ذكي مبكر',
        matches: earlyCount,
      },
    ];
  }, [scanResults]);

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

  const dailyLossLimitUsd = autoTradingStatus?.dailyLossLimitUsd ?? portfolio.config.dailyLossLimitUsd ?? 50;
  const dailyLossUsd = typeof autoTradingStatus?.dailyLossUsd === 'number' ? autoTradingStatus.dailyLossUsd : 0;

  const balanceGate = useMemo(
    () =>
      validateAutoTradingBalanceGate({
        executionMode,
        positionSizeUsd: sizeUsdDraft,
        maxSingleOrderUsd: portfolio.config.maxSingleOrderUsd,
        paperCashBalanceUsd: portfolio.cashBalanceUsd,
        binanceConfigured: binanceSpotStatus?.configured,
        binanceCanTrade: binanceSpotStatus?.canTrade,
        binanceUsdtFreeBalance: binanceSpotStatus?.usdtFreeBalance ?? null,
      }),
    [
      executionMode,
      sizeUsdDraft,
      portfolio.config.maxSingleOrderUsd,
      portfolio.cashBalanceUsd,
      binanceSpotStatus,
    ]
  );

  const activeMarginPct = isScalpMode ? scalpProfitDraft : targetPctDraft;
  const feePct = Number.isFinite(portfolio.config.feePct) ? portfolio.config.feePct : 0.1;
  const roundTripFeePct = Number((feePct * 2).toFixed(2));
  const activeEstimatedNetUsd = Number(((sizeUsdDraft * Math.max(0.1, activeMarginPct)) / 100).toFixed(2));
  const liveBtcPrice = liveScanBySymbol.get('BTCUSDT')?.price ?? btcRegime?.btcPrice ?? 0;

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
      } else if (successMsg) {
        setActionBanner({ tone: 'emerald', text: successMsg });
      }
    } finally {
      setSaving(false);
    }
  };

  const handleToggleAutoRun = async () => {
    const nextEnabled = !portfolio.config.autoTradingEnabled;
    const patch: Partial<PaperPortfolioConfig> = {
      autoTradingEnabled: nextEnabled,
      positionSizeUsd: Math.max(10, Number(sizeUsdDraft) || 100),
      targetProfitPct: Math.max(0.5, Number(targetPctDraft) || 2),
      pinnedScalpProfitPct: Math.max(0.35, Number(scalpProfitDraft) || 1.2),
      targetMode,
      useAdaptiveTargets: targetMode === 'technical',
    };
    await applyConfigPatch(
      patch,
      nextEnabled
        ? isAr
          ? 'تم تشغيل محرك التداول الآلي بنجاح — يبحث عن أفضل فرصة وينفذ الأهداف تلقائياً.'
          : 'Auto-trading engine is now active.'
        : isAr
          ? 'تم إيقاف التشغيل الآلي — تظل الصفقات المفتوحة تحت المراقبة.'
          : 'Auto-trading paused. Open positions remain monitored.'
    );
  };

  const handleSaveQuickInputs = async () => {
    await applyConfigPatch(
      {
        positionSizeUsd: Math.max(10, Number(sizeUsdDraft) || 100),
        targetProfitPct: Math.max(0.5, Number(targetPctDraft) || 2),
        pinnedScalpProfitPct: Math.max(0.35, Number(scalpProfitDraft) || 1.2),
        pinnedScalpSymbol: pinnedSymbolDraft ? normalizeUsdtSymbol(pinnedSymbolDraft) : '',
        targetMode,
        useAdaptiveTargets: targetMode === 'technical',
      },
      isAr ? 'تم حفظ مبلغ الدخول ونسبة الربح المستهدفة.' : 'Budget & target profit saved.'
    );
  };

  const handleManualOpenCandidate = async (q: QueuedAutoOpportunity) => {
    if (!onOpenOpportunity) return;
    setOpeningSymbol(q.symbol);
    setActionBanner(null);
    try {
      const existingOpp = oppBySymbol.get(q.symbol);
      const fallbackOpp: PaperStrategyOpportunity = existingOpp ?? {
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
        riskPct: stopLossPctDraft,
        riskRewardRatio: 2,
        reasonAr: q.blockerAr,
        reasonEn: q.blockerEn,
        spotOnly: true,
        eligibleForAuto: true,
        eligibilityReasonAr: q.blockerAr,
        eligibilityReasonEn: q.blockerEn,
        eligibilityState: 'ready',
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
            ? `تم دخول صفقة ${q.symbol} بنجاح — تم ربط الهدف التلقائي.`
            : `Entered ${q.symbol} Spot position with automated exit.`,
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

  const equityPoints = useMemo(() => {
    const pts = (portfolio.equityHistory || []).slice(-32).map((p) => p.equityUsd);
    if (pts.length < 2) return '';
    const min = Math.min(...pts);
    const max = Math.max(...pts);
    const span = Math.max(1, max - min);
    return pts
      .map((val, idx) => {
        const x = (idx / (pts.length - 1)) * 260;
        const y = 52 - ((val - min) / span) * 44;
        return `${x.toFixed(1)},${y.toFixed(1)}`;
      })
      .join(' ');
  }, [portfolio.equityHistory]);

  return (
    <div
      dir={isAr ? 'rtl' : 'ltr'}
      className="max-w-[1440px] mx-auto px-3 sm:px-5 py-4 space-y-5 text-slate-100"
    >
      {/* 1. PROFESSIONAL LIVE TERMINAL HEADER */}
      <header className="rounded-2xl border border-[#1E314F] bg-gradient-to-b from-[#0E1A30] to-[#08101E] shadow-xl shadow-black/30 overflow-hidden">
        <div
          className={`h-[2px] w-full ${
            isLiveMode
              ? 'bg-gradient-to-r from-[#F0B90B] via-amber-400 to-emerald-400'
              : 'bg-gradient-to-r from-emerald-400 via-sky-400 to-[#F0B90B]'
          }`}
        />

        <div className="px-4 sm:px-6 py-4 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3.5 min-w-0">
            <div className="w-11 h-11 rounded-2xl bg-gradient-to-br from-emerald-500/25 to-sky-500/10 border border-emerald-400/40 flex items-center justify-center shrink-0 shadow-inner">
              <Cpu className="w-6 h-6 text-emerald-300" />
            </div>
            <div className="min-w-0 space-y-1">
              <div className="flex flex-wrap items-center gap-2.5">
                <h1 className="text-base sm:text-lg font-bold tracking-tight text-white">
                  {isAr ? 'غرفة التداول الحي والاسكالبينغ الآلي' : 'Live Auto-Trading & Scalping Terminal'}
                </h1>
                <span className="text-xs text-slate-600" aria-hidden="true">·</span>
                <span className={`text-xs font-semibold ${isLiveMode ? 'text-[#F0B90B]' : 'text-sky-300'}`}>
                  {isLiveMode
                    ? isAr
                      ? 'حساب Binance الحقيقي Spot'
                      : 'Binance Live Spot'
                    : isAr
                      ? 'محفظة المحاكاة الذكية Paper'
                      : 'Paper Smart Simulator'}
                </span>
                <span className="text-xs text-slate-600" aria-hidden="true">·</span>
                <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-emerald-300">
                  <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
                  <span>{isAr ? 'بث Binance المباشر' : 'Binance WS Live'}</span>
                </span>
              </div>
              <p className="text-xs text-slate-400">
                {isAr
                  ? 'حدد مبلغ الصفقة ونسبة الربح فقط — المحرك ينتقي العملة، يدخل فوراً، ويعلّق أمر البيع على المنصة تلقائياً.'
                  : 'Set budget and target profit % only — engine handles selection, instant entry, and Limit TP.'}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            {/* Mode Switch */}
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
                className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap ${
                  !isLiveMode
                    ? 'bg-[#172844] text-white border border-sky-400/35 shadow-sm'
                    : 'text-slate-400 hover:text-white border border-transparent'
                }`}
              >
                {isAr ? 'محاكاة Paper' : 'Paper Sim'}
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
                className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap ${
                  isLiveMode
                    ? 'bg-[#F0B90B] text-[#09101E]'
                    : 'text-slate-400 hover:text-amber-300 border border-transparent'
                }`}
              >
                {isAr ? 'تداول حقيقي Binance' : 'Binance Live'}
              </button>
            </div>

            <button
              type="button"
              onClick={() => setShowApiKeys((v) => !v)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-[#223759] bg-[#0A1527] text-xs font-medium text-slate-200 hover:border-amber-400/50 hover:text-white transition-colors whitespace-nowrap"
            >
              <KeyRound className="w-3.5 h-3.5 text-[#F0B90B]" />
              <span>{isAr ? 'مفاتيح Binance' : 'API Keys'}</span>
            </button>

            {onTriggerScan && (
              <button
                type="button"
                disabled={scanningNow}
                onClick={handleScanRefresh}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-[#223759] bg-[#0A1527] text-xs font-medium text-slate-200 hover:border-emerald-400/50 hover:text-white transition-colors whitespace-nowrap disabled:opacity-60"
              >
                <RefreshCw className={`w-3.5 h-3.5 text-emerald-400 ${scanningNow ? 'animate-spin' : ''}`} />
                <span>{isAr ? 'فحص السوق' : 'Scan Now'}</span>
              </button>
            )}

            {onGoToRadar && (
              <button
                type="button"
                onClick={onGoToRadar}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-[#223759] bg-[#0A1527] text-xs font-medium text-slate-200 hover:border-sky-400/50 hover:text-white transition-colors whitespace-nowrap"
              >
                <Radar className="w-3.5 h-3.5 text-sky-400" />
                <span>{isAr ? 'رادار الفرص' : 'Radar'}</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => setActiveSettingModal('advanced')}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl border border-sky-400/50 bg-sky-500/20 text-xs font-bold text-sky-200 hover:bg-sky-500/30 transition-colors whitespace-nowrap shadow-lg"
            >
              <SlidersHorizontal className="w-4 h-4 text-sky-300" />
              <span>{isAr ? '⚙ الإعدادات' : '⚙ Settings'}</span>
            </button>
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
          <div className="px-5 py-3 bg-amber-950/35 border-t border-amber-500/25 flex flex-wrap items-center justify-between gap-3 text-xs text-amber-200">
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

      {/* 2. CENTERED PROFIT/LOSS CARD & 3 TOP METRIC CARDS */}
      <section className="grid grid-cols-1 xl:grid-cols-[340px_minmax(0,1fr)] gap-4 items-center">
        <div className="rounded-2xl border border-[#1E314F] bg-gradient-to-b from-[#0E1A30] to-[#08101E] shadow-xl shadow-black/25 flex items-center justify-center">
          <CenteredProfitLossCard
            totalPnlPct={stats.totalPnlPct}
            totalPnlUsd={stats.totalPnlUsd}
            winRatePct={stats.winRatePct}
            wins={stats.winsCount}
            losses={stats.lossesCount}
            isLiveMode={isLiveMode}
            isAr={isAr}
          />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
          {/* KPI 1: Available Balance / Equity */}
          <div className="rounded-2xl border border-amber-400/30 bg-gradient-to-b from-[#0D1A2D] to-[#08101E] p-4 flex items-center justify-between gap-3 shadow-lg">
            <div className="space-y-1 min-w-0">
              <div className="text-xs font-medium text-slate-400">
                {isLiveMode
                  ? isAr
                    ? 'الرصيد المتاح USDT (Binance)'
                    : 'Binance Free USDT'
                  : isAr
                    ? 'الرصيد الإجمالي للمحفظة'
                    : 'Total Portfolio Equity'}
              </div>
              <div className="font-mono text-2xl font-bold tabular-nums text-white tracking-tight">
                {isLiveMode
                  ? binanceSpotStatus?.usdtFreeBalance !== null && binanceSpotStatus?.usdtFreeBalance !== undefined
                    ? `$${binanceSpotStatus.usdtFreeBalance.toLocaleString('en-US', {
                        minimumFractionDigits: 2,
                        maximumFractionDigits: 2,
                      })}`
                    : '—'
                  : `$${stats.totalEquityUsd.toLocaleString('en-US', {
                      minimumFractionDigits: 2,
                      maximumFractionDigits: 2,
                    })}`}
              </div>
              <div className="text-[11px] font-mono tabular-nums text-slate-400">
                {isLiveMode
                  ? `${openPositions.length}/${portfolio.config.maxOpenPositions} ${isAr ? 'صفقات حية' : 'live open'}`
                  : `${isAr ? 'كاش حر' : 'Free Cash'}: $${portfolio.cashBalanceUsd.toFixed(2)}`}
              </div>
            </div>
            <div className="w-12 h-12 rounded-xl bg-gradient-to-br from-[#F0B90B]/20 to-[#F0B90B]/5 border border-[#F0B90B]/35 flex items-center justify-center shrink-0">
              <Coins className="w-6 h-6 text-[#F0B90B]" />
            </div>
          </div>

          {/* KPI 2: Win Rate */}
          <div className="rounded-2xl border border-sky-400/30 bg-gradient-to-b from-[#0D1A2D] to-[#08101E] p-4 flex items-center justify-between gap-3 shadow-lg">
            <div className="space-y-1 min-w-0">
              <div className="text-xs font-medium text-slate-400">
                {isAr ? 'نسبة النجاح ومعامل الربح' : 'Win Rate & Profit Factor'}
              </div>
              <div className="font-mono text-2xl font-bold tabular-nums text-sky-300 tracking-tight">
                {stats.winRatePct.toFixed(1)}%
              </div>
              <div className="text-[11px] font-mono tabular-nums text-slate-400">
                {stats.winsCount}W / {stats.lossesCount}L · PF{' '}
                {stats.profitFactor >= 99 ? '∞' : stats.profitFactor.toFixed(2)}
              </div>
            </div>
            <div className="w-12 h-12 rounded-xl bg-gradient-to-br from-sky-500/20 to-sky-500/5 border border-sky-400/30 flex items-center justify-center shrink-0">
              <Award className="w-6 h-6 text-sky-400" />
            </div>
          </div>

          {/* KPI 3: Per-Trade Target & Spot Protection */}
          <div className="rounded-2xl border border-emerald-400/25 bg-gradient-to-b from-[#0D1A2D] to-[#08101E] p-4 flex items-center justify-between gap-3 shadow-lg">
            <div className="space-y-1 min-w-0">
              <div className="text-xs font-medium text-slate-400">
                {isAr ? 'هدف الصفقة والحماية' : 'Trade Target & Shield'}
              </div>
              <div className="font-mono text-2xl font-bold tabular-nums text-emerald-400 tracking-tight">
                +${activeEstimatedNetUsd.toFixed(2)}
                <span className="text-xs font-normal text-slate-400 ms-1.5">
                  (+{activeMarginPct.toFixed(2)}%)
                </span>
              </div>
              <div className="text-[11px] text-slate-300 truncate">
                {stopLossEnabled
                  ? isAr
                    ? `وقف خسارة -${stopLossPctDraft}%`
                    : `SL -${stopLossPctDraft}%`
                  : smartDcaEnabled
                    ? isAr
                      ? `بدون وقف خسارة · تعزيز ذكي -${dcaTriggerDraft}%`
                      : `No SL · Smart DCA -${dcaTriggerDraft}%`
                    : isAr
                      ? 'بدون وقف خسارة (Spot Hold)'
                      : 'No Stop-Loss (Spot Hold)'}
              </div>
            </div>
            <div className="w-12 h-12 rounded-xl bg-gradient-to-br from-emerald-500/20 to-sky-500/5 border border-emerald-400/30 flex items-center justify-center shrink-0">
              <Target className="w-6 h-6 text-emerald-300" />
            </div>
          </div>
        </div>
      </section>

      {/* 3. MAIN 3-COLUMN BENTO LIVE TERMINAL */}
      <div className="grid grid-cols-1 xl:grid-cols-[290px_minmax(0,1fr)_295px] gap-4 items-start">
        {/* RAIL 1 (Right in RTL): AUTO-TRADING ENGINE + SIMPLE 2 INPUTS + MARKET GUARD */}
        <aside className="space-y-4">
          <section className="rounded-2xl border border-[#22395D] bg-gradient-to-b from-[#0E1A30] to-[#08101E] p-4 space-y-4 shadow-xl shadow-black/25">
            {/* Engine Header + Robot Vector Medallion */}
            <div className="flex items-center justify-between gap-3">
              <div className="space-y-0.5">
                <h2 className="text-sm font-bold text-white">
                  {isAr ? 'محرك التداول الآلي' : 'Auto-Trading Engine'}
                </h2>
                <div className="flex items-center gap-1.5 text-xs">
                  <span
                    className={`w-2 h-2 rounded-full ${
                      portfolio.config.autoTradingEnabled ? 'bg-emerald-400 animate-pulse' : 'bg-slate-500'
                    }`}
                  />
                  <span
                    className={
                      portfolio.config.autoTradingEnabled
                        ? 'text-emerald-300 font-semibold'
                        : 'text-slate-400'
                    }
                  >
                    {portfolio.config.autoTradingEnabled
                      ? isAr
                        ? 'نشط ويعمل آلياً'
                        : 'Active & Hunting'
                      : isAr
                        ? 'متوقف مؤقتاً'
                        : 'Standby'}
                  </span>
                </div>
              </div>

              <div
                className={`w-12 h-12 rounded-2xl border flex items-center justify-center shrink-0 transition-colors ${
                  portfolio.config.autoTradingEnabled
                    ? 'bg-emerald-500/20 border-emerald-400/50 text-emerald-300'
                    : 'bg-sky-500/10 border-sky-400/30 text-sky-300'
                }`}
              >
                <Bot className="w-6 h-6" />
              </div>
            </div>

            {/* Dominant Start / Pause CTA */}
            <button
              type="button"
              disabled={saving}
              onClick={handleToggleAutoRun}
              className={`w-full inline-flex items-center justify-center gap-2 px-4 py-3 rounded-xl text-sm font-bold transition-colors whitespace-nowrap shadow-md ${
                portfolio.config.autoTradingEnabled
                  ? 'bg-rose-500 hover:bg-rose-600 text-white'
                  : 'bg-emerald-500 hover:bg-emerald-400 text-[#04140E]'
              }`}
            >
              {portfolio.config.autoTradingEnabled ? (
                <>
                  <Square className="w-4 h-4 fill-current" />
                  <span>{isAr ? 'إيقاف البوت الآلي' : 'Stop Auto-Bot'}</span>
                </>
              ) : (
                <>
                  <Play className="w-4 h-4 fill-current" />
                  <span>{isAr ? 'تشغيل البوت الآلي' : 'Start Auto-Bot'}</span>
                </>
              )}
            </button>

            {/* Simple User Inputs Section */}
            <div className="pt-3 border-t border-[#182945] space-y-3.5">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-200">
                <SlidersHorizontal className="w-3.5 h-3.5 text-sky-400" />
                <span>{isAr ? 'إعدادات التداول السريعة' : 'Quick Order Controls'}</span>
              </div>

              {/* 1. Trading Style */}
              <div className="space-y-1.5">
                <span className="block text-[11px] text-slate-400">
                  {isAr ? '1. نمط التداول الآلي' : '1. Auto Style'}
                </span>
                <div className="grid grid-cols-2 gap-1 p-1 rounded-xl border border-[#1C2E4B] bg-[#060C18]">
                  <button
                    type="button"
                    disabled={saving}
                    onClick={() =>
                      applyConfigPatch({
                        pinnedScalpEnabled: true,
                        pinnedScalpAutoRotate: true,
                        autoStrategyMode: 'scalping_strict',
                      })
                    }
                    className={`px-2.5 py-2 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap ${
                      isScalpMode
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
                      })
                    }
                    className={`px-2.5 py-2 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap ${
                      !isScalpMode
                        ? 'bg-emerald-500 text-[#04140E]'
                        : 'text-slate-300 hover:text-white'
                    }`}
                  >
                    {isAr ? 'تداول ذكي شامل' : 'Smart Auto'}
                  </button>
                </div>
              </div>

              {/* 2. Order Budget with - / + steppers */}
              <div className="space-y-1.5">
                <span className="block text-[11px] text-slate-400">
                  {isAr ? '2. حجم الصفقة (USDT)' : '2. Order Budget (USDT)'}
                </span>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    aria-label={isAr ? 'إنقاص المبلغ' : 'Decrease budget'}
                    onClick={() => setSizeUsdDraft((v) => Math.max(10, Number(v) - 25))}
                    className="p-2.5 rounded-lg border border-[#223657] bg-[#081121] text-slate-300 hover:text-white"
                  >
                    <Minus className="w-3.5 h-3.5" />
                  </button>
                  <input
                    type="number"
                    min={10}
                    max={5000}
                    step={10}
                    value={sizeUsdDraft}
                    onChange={(e) => setSizeUsdDraft(Number(e.target.value))}
                    className="w-full rounded-lg border border-[#223657] bg-[#060C18] px-3 py-2 text-center font-mono text-sm font-bold tabular-nums text-white outline-none focus:border-emerald-400"
                  />
                  <button
                    type="button"
                    aria-label={isAr ? 'زيادة المبلغ' : 'Increase budget'}
                    onClick={() => setSizeUsdDraft((v) => Math.min(5000, Number(v) + 25))}
                    className="p-2.5 rounded-lg border border-[#223657] bg-[#081121] text-slate-300 hover:text-white"
                  >
                    <Plus className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>

              {/* 3. Target Profit % & Mode */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-[11px]">
                  <span className="text-slate-400">
                    {isAr ? '3. هدف الربح (%)' : '3. Target Profit (%)'}
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      applyConfigPatch({
                        targetMode: targetMode === 'technical' ? 'percentage' : 'technical',
                        useAdaptiveTargets: targetMode !== 'technical',
                      })
                    }
                    className="text-sky-400 hover:text-sky-300 font-medium"
                  >
                    {targetMode === 'technical'
                      ? isAr
                        ? 'ذكي أمام الجدار'
                        : 'Tech Wall'
                      : isAr
                        ? 'نسبة صافية %'
                        : 'Strict %'}
                  </button>
                </div>
                <div className="relative">
                  <input
                    type="number"
                    min={isScalpMode ? 0.35 : 0.5}
                    max={20}
                    step={0.1}
                    value={isScalpMode ? scalpProfitDraft : targetPctDraft}
                    onChange={(e) => {
                      const val = Number(e.target.value);
                      if (isScalpMode) setScalpProfitDraft(val);
                      else setTargetPctDraft(val);
                    }}
                    className="w-full rounded-lg border border-[#223657] bg-[#060C18] px-3 py-2 font-mono text-sm font-bold tabular-nums text-emerald-400 outline-none focus:border-emerald-400"
                  />
                  <span className="absolute inset-y-0 end-3 flex items-center text-[11px] font-mono tabular-nums text-slate-400">
                    % · +${activeEstimatedNetUsd.toFixed(2)}
                  </span>
                </div>
              </div>

              {/* Apply + Protections Toggle */}
              <div className="grid grid-cols-2 gap-2 pt-1">
                <button
                  type="button"
                  disabled={saving}
                  onClick={handleSaveQuickInputs}
                  className="px-3 py-2 rounded-lg bg-[#162742] hover:bg-[#1E3356] border border-[#29436D] text-xs font-bold text-white transition-colors whitespace-nowrap"
                >
                  {isAr ? 'حفظ القيم' : 'Apply'}
                </button>
                <button
                  type="button"
                  onClick={() => setShowAdvancedSettings((v) => !v)}
                  className={`inline-flex items-center justify-center gap-1 px-2.5 py-2 rounded-lg border text-xs font-medium transition-colors whitespace-nowrap ${
                    showAdvancedSettings
                      ? 'border-sky-400/50 bg-sky-500/15 text-sky-300'
                      : 'border-[#223657] bg-[#081121] text-slate-300 hover:text-white'
                  }`}
                >
                  <span>{isAr ? 'متقدم' : 'Protections'}</span>
                  {showAdvancedSettings ? (
                    <ChevronUp className="w-3.5 h-3.5" />
                  ) : (
                    <ChevronDown className="w-3.5 h-3.5" />
                  )}
                </button>
              </div>
            </div>

            {/* Active Protections Summary */}
            <div className="pt-3 border-t border-[#182945] space-y-2 text-[11px]">
              <div className="flex items-center justify-between text-slate-300">
                <span>{isAr ? 'نوع البيع التلقائي' : 'Auto Exit Order'}</span>
                <span className="font-mono text-emerald-300 font-semibold">
                  {useMakerLimitExit ? 'Maker LIMIT' : 'Market'}
                </span>
              </div>
              <div className="flex items-center justify-between text-slate-300">
                <span>{isAr ? 'وقف الخسارة' : 'Stop-Loss'}</span>
                <span className={stopLossEnabled ? 'text-rose-300 font-mono' : 'text-emerald-300 font-semibold'}>
                  {stopLossEnabled ? `-${stopLossPctDraft}%` : isAr ? 'بدون (Spot Hold)' : 'None (Spot)'}
                </span>
              </div>
              <div className="flex items-center justify-between text-slate-300">
                <span>{isAr ? 'التعزيز الذكي DCA' : 'Smart DCA'}</span>
                <span className="font-mono text-sky-300">
                  {smartDcaEnabled ? `-${dcaTriggerDraft}% (×${dcaMaxAddsDraft})` : isAr ? 'معطّل' : 'Off'}
                </span>
              </div>
            </div>
          </section>

          {/* Market Regime & Binance Spot Card */}
          <section className="rounded-2xl border border-[#1E314F] bg-gradient-to-b from-[#0C172B] to-[#08101E] p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Gauge className="w-4 h-4 text-sky-400" />
                <h3 className="text-xs font-bold text-white">
                  {isAr ? 'حالة السوق ودرع BTC' : 'Market Sentiment & BTC'}
                </h3>
              </div>
              {liveBtcPrice > 0 && (
                <LivePriceReadout price={liveBtcPrice} baseClassName="text-xs font-bold text-white" />
              )}
            </div>

            <div className="flex items-center justify-between gap-2 text-xs">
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
                    ? 'جاري قراءة السوق'
                    : 'Reading BTC'}
              </span>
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
                        ? 'تم تعطيل درع البيتكوين — العملات البديلة متاحة للفحص.'
                        : 'BTC Guard disabled.'
                  )
                }
                className={`px-2 py-1 rounded-md text-[11px] font-semibold transition-colors ${
                  respectBtcGuard
                    ? isBtcAltBlocked
                      ? 'bg-amber-400/20 text-amber-300'
                      : 'bg-emerald-500/15 text-emerald-300'
                    : 'bg-slate-700/60 text-slate-300'
                }`}
              >
                {respectBtcGuard ? (isAr ? 'درع BTC: مفعّل' : 'Guard ON') : isAr ? 'درع BTC: معطّل' : 'Guard OFF'}
              </button>
            </div>

            <div className="pt-2.5 border-t border-[#162540] flex items-center justify-between gap-2 text-[11px]">
              <span className="flex items-center gap-1.5 text-slate-400">
                <ShieldCheck className={`w-3.5 h-3.5 ${binanceSpotStatus?.canTrade ? 'text-[#F0B90B]' : 'text-slate-500'}`} />
                <span>Binance Spot API</span>
              </span>
              <span className={binanceSpotStatus?.configured ? 'text-[#F0B90B] font-semibold' : 'text-slate-400'}>
                {binanceSpotStatus?.configured
                  ? binanceSpotStatus.canTrade
                    ? isAr
                      ? 'متصل وجاهز'
                      : 'Connected'
                    : isAr
                      ? 'للقراءة فقط'
                      : 'Read-only'
                  : isAr
                    ? 'محاكاة / غير مربوط'
                    : 'Sim / Unlinked'}
              </span>
            </div>
          </section>

          {/* Selected Coin Market Condition Card */}
          {(() => {
            const activeSelSymbol = pinnedSymbolDraft || openPositions[0]?.symbol || queuedOpportunities[0]?.symbol || 'BTCUSDT';
            const selScan = liveScanBySymbol.get(activeSelSymbol) || scanResults.find(r => r.symbol === activeSelSymbol);
            const selPrice = selScan?.price ?? liveBtcPrice;
            const selChange = selScan?.priceChangePercent ?? 0;
            const selRsi = selScan?.primaryIndicators?.rsi ?? 58;
            const selSurge = selScan?.primaryIndicators?.volumeRatio20 ?? 1.8;
            const isBullish = selChange >= 0 && selRsi >= 48;

            return (
              <section className="rounded-2xl border border-[#1E314F] bg-gradient-to-b from-[#0C172B] to-[#08101E] p-4 space-y-3 shadow-lg">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <TrendingUp className={`w-4 h-4 ${isBullish ? 'text-emerald-400' : 'text-rose-400'}`} />
                    <h3 className="text-xs font-bold text-white">
                      {isAr ? `حالة السوق للعملة (${activeSelSymbol})` : `Market Condition: ${activeSelSymbol}`}
                    </h3>
                  </div>
                  <button
                    type="button"
                    onClick={() => setActiveSettingModal('advanced')}
                    className="text-[11px] text-sky-400 hover:text-sky-300 font-medium"
                  >
                    {isAr ? 'إعدادات واسعة ⚙' : 'Wide Settings ⚙'}
                  </button>
                </div>

                <div className="grid grid-cols-2 gap-2 font-mono tabular-nums text-xs">
                  <div className="rounded-xl bg-[#070E1C] border border-[#162540] p-2.5">
                    <div className="text-[10px] font-sans text-slate-400">{isAr ? 'الاتجاه والزخم' : 'Trend & Momentum'}</div>
                    <div className={`font-bold mt-0.5 ${isBullish ? 'text-emerald-400' : 'text-amber-300'}`}>
                      {isBullish ? (isAr ? 'صاعد قوي (Bullish)' : 'Strong Bullish') : (isAr ? 'تجميع / حذر' : 'Consolidating')}
                    </div>
                  </div>
                  <div className="rounded-xl bg-[#070E1C] border border-[#162540] p-2.5">
                    <div className="text-[10px] font-sans text-slate-400">{isAr ? 'مؤشر القوة RSI' : 'RSI & Volume'}</div>
                    <div className="font-bold text-sky-300 mt-0.5">
                      RSI {selRsi.toFixed(0)} · {selSurge.toFixed(1)}× Vol
                    </div>
                  </div>
                </div>

                <div className="flex items-center justify-between text-[11px] text-slate-300">
                  <span>{isAr ? 'السعر الحالي وسجل التغير' : 'Live Price & Change'}</span>
                  <div className="font-mono tabular-nums flex items-center gap-1.5">
                    <LivePriceReadout price={selPrice} baseClassName="text-white font-bold" />
                    <span className={selChange >= 0 ? 'text-emerald-400' : 'text-rose-400'}>
                      {selChange >= 0 ? '+' : ''}{selChange.toFixed(2)}%
                    </span>
                  </div>
                </div>
              </section>
            );
          })()}
        </aside>

        {/* CENTER STAGE: 4-STAGE PIPELINE + OPEN TRADES + UPCOMING QUEUE */}
        <main className="space-y-4 min-w-0">
          {/* 4-Stage Visual Auto-Bot Pipeline Strip */}
          <section className="rounded-2xl border border-[#1E314F] bg-[#091222] p-3.5 space-y-3 shadow-lg">
            <div className="grid grid-cols-2 md:grid-cols-4 gap-2.5">
              <div
                className={`rounded-xl border px-3 py-2.5 ${
                  balanceGate.ok ? 'border-emerald-500/30 bg-emerald-950/15' : 'border-rose-500/35 bg-rose-950/20'
                }`}
              >
                <div className="flex items-center justify-between text-[11px]">
                  <span className="text-slate-400">{isAr ? '1. تأكيد الرصيد' : '1. Balance'}</span>
                  <span className={`font-mono font-bold ${balanceGate.ok ? 'text-emerald-400' : 'text-rose-400'}`}>
                    {balanceGate.ok ? 'OK' : 'LOW'}
                  </span>
                </div>
                <div className="mt-0.5 font-mono text-xs font-bold tabular-nums text-white truncate">
                  {balanceGate.availableBalanceUsd !== null
                    ? `$${balanceGate.availableBalanceUsd.toFixed(0)} / $${balanceGate.requiredOrderUsd.toFixed(0)}`
                    : isAr
                      ? 'بانتظار الربط'
                      : 'Pending'}
                </div>
              </div>

              <div className="rounded-xl border border-[#1E314F] bg-[#0B1528] px-3 py-2.5">
                <div className="flex items-center justify-between text-[11px]">
                  <span className="text-slate-400">{isAr ? '2. المسح الحي' : '2. Market Scan'}</span>
                  <span className="font-mono font-bold tabular-nums text-sky-300">{scannedMarketCount}</span>
                </div>
                <div className="mt-0.5 text-xs font-semibold text-slate-200 truncate">
                  {scannedMarketCount > 0
                    ? isAr
                      ? `${scannedMarketCount} زوجاً مفحوصاً`
                      : `${scannedMarketCount} pairs scanned`
                    : isAr
                      ? 'اضغط «فحص السوق»'
                      : 'Run market scan'}
                </div>
              </div>

              <div
                className={`rounded-xl border px-3 py-2.5 ${
                  isBtcAltBlocked ? 'border-amber-500/35 bg-amber-950/20' : 'border-[#1E314F] bg-[#0B1528]'
                }`}
              >
                <div className="flex items-center justify-between text-[11px]">
                  <span className="text-slate-400">{isAr ? '3. الفلترة' : '3. Filter'}</span>
                  <span className="font-mono font-bold tabular-nums text-white">{currentMinScore}+</span>
                </div>
                <div className="mt-0.5 text-xs font-semibold truncate">
                  {isBtcAltBlocked ? (
                    <span className="text-amber-300">
                      {isAr ? `محجوب (${btcBlockedAltCount || 'كل'}) BTC` : 'BTC Guard Pause'}
                    </span>
                  ) : (
                    <span className="text-emerald-300 font-mono tabular-nums">
                      {isAr ? `مرشح جاهز: ${queuedOpportunities.length}` : `Fits: ${queuedOpportunities.length}`}
                    </span>
                  )}
                </div>
              </div>

              <div
                className={`rounded-xl border px-3 py-2.5 ${
                  openPositions.length > 0 || queuedOpportunities.some((q) => q.readyToEnter)
                    ? 'border-emerald-500/35 bg-emerald-950/15'
                    : 'border-[#1E314F] bg-[#0B1528]'
                }`}
              >
                <div className="flex items-center justify-between text-[11px]">
                  <span className="text-slate-400">{isAr ? '4. القنص والبيع' : '4. Execution'}</span>
                  <span className="font-mono font-bold tabular-nums text-emerald-300">
                    {openPositions.length}/{portfolio.config.maxOpenPositions}
                  </span>
                </div>
                <div className="mt-0.5 text-xs font-semibold text-slate-200 truncate">
                  {openPositions.length > 0
                    ? `${openPositions[0].symbol} · Limit`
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
                      isAr ? 'تم فتح العملات البديلة للمحاكاة والفحص.' : 'Altcoin candidates unlocked.'
                    )
                  }
                  className="px-3 py-1 rounded-lg bg-amber-400 hover:bg-amber-300 text-[#09101E] font-bold text-xs whitespace-nowrap"
                >
                  {isAr ? 'فتح البديلات الآن' : 'Unlock Altcoins'}
                </button>
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-400">
              <div className="flex items-center gap-1.5 min-w-0">
                <Zap className={`w-3.5 h-3.5 shrink-0 ${portfolio.config.autoTradingEnabled ? 'text-emerald-400' : 'text-slate-500'}`} />
                <span className="text-slate-200 truncate">
                  {autoTradingStatus?.lastSkipReason ||
                    (isAr ? 'جاهز لالتقاط أفضل فرصة من جميع الاستراتيجيات' : 'Ready to pick top setup across all engines')}
                </span>
              </div>
              {autoTradingStatus?.reconciliationSummary && (
                <span className="font-mono text-sky-300 truncate">{autoTradingStatus.reconciliationSummary}</span>
              )}
            </div>
          </section>

          {/* Active Managed Positions */}
          <section className="rounded-2xl border border-[#1E314F] bg-gradient-to-b from-[#0C172B] to-[#08101E] p-4 sm:p-5 space-y-3.5 shadow-xl">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Activity className="w-4 h-4 text-emerald-400" />
                <h2 className="text-sm sm:text-base font-bold text-white">
                  {isAr
                    ? `الصفقات المفتوحة (${openPositions.length} / ${portfolio.config.maxOpenPositions})`
                    : `Active Positions (${openPositions.length} / ${portfolio.config.maxOpenPositions})`}
                </h2>
              </div>
              <span className="text-[11px] text-slate-400">
                {isAr ? 'إغلاق فوري استجابة تامة' : 'Instant response manual close'}
              </span>
            </div>

            {openPositions.length === 0 ? (
              <div className="rounded-xl border border-dashed border-[#1E314F] bg-[#070E1B] px-4 py-8 text-center space-y-2">
                <p className="text-xs font-semibold text-white">
                  {portfolio.config.autoTradingEnabled
                    ? isAr
                      ? 'المحرك يراقب السوق لحظياً لاقتناص العملة ودخولها آلياً'
                      : 'Engine actively scanning and waiting for sniper entry'
                    : isAr
                      ? 'لا توجد صفقات مفتوحة حالياً — شغّل البوت الآلي أو اختر صفقة من قائمة الانتظار'
                      : 'No active trades — start Auto-Bot or pick a candidate below'}
                </p>
                <p className="text-[11px] text-slate-400">
                  {isAr
                    ? 'بمجرد دخول الصفقة ستظهر هنا مع زر الإغلاق الفوري وأمر البيع المعلق.'
                    : 'Once filled, active PnL and instant close button appear here.'}
                </p>
              </div>
            ) : (
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-3.5">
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
                  const isWinning = liveNetPnlUsd >= 0;

                  return (
                    <article
                      key={pos.id}
                      className="rounded-xl border border-[#22395D] bg-[#070E1C] hover:border-sky-400/50 transition-colors p-4 space-y-3"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <div className="flex items-center gap-2">
                            <span className="font-mono text-base font-bold text-white">{pos.symbol}</span>
                            <span className="text-xs text-slate-600" aria-hidden="true">·</span>
                            <span className="font-mono text-xs text-sky-300">{pos.timeframe}</span>
                            <span className="text-xs text-slate-600" aria-hidden="true">·</span>
                            <span
                              className={`text-[11px] font-semibold ${
                                pos.executionMode === 'live_binance' ? 'text-[#F0B90B]' : 'text-slate-300'
                              }`}
                            >
                              {pos.executionMode === 'live_binance' ? 'Live' : 'Paper'}
                            </span>
                          </div>
                          <div className="text-[11px] font-mono tabular-nums text-slate-400 mt-0.5">
                            ${pos.initialNotionalUsd.toFixed(0)} · {pos.remainingQty.toFixed(4)} {pos.baseAsset}
                          </div>
                        </div>

                        <div className="text-end font-mono tabular-nums">
                          <div className={`text-xl font-bold ${isWinning ? 'text-emerald-400' : 'text-rose-400'}`}>
                            {liveNetPnlUsd >= 0 ? '+' : '−'}${Math.abs(liveNetPnlUsd).toFixed(2)}
                          </div>
                          <div className={`text-[11px] font-semibold ${isWinning ? 'text-emerald-300' : 'text-rose-300'}`}>
                            {liveNetPnlPct >= 0 ? '+' : ''}
                            {liveNetPnlPct.toFixed(2)}%
                          </div>
                        </div>
                      </div>

                      <div className="grid grid-cols-3 gap-2 py-2 border-y border-[#142238] font-mono tabular-nums text-xs">
                        <div>
                          <div className="text-[10px] font-sans text-slate-400">{isAr ? 'الدخول' : 'Entry'}</div>
                          <div className="text-slate-200 font-semibold">${formatPrice(pos.entryPrice)}</div>
                        </div>
                        <div>
                          <div className="text-[10px] font-sans text-slate-400">{isAr ? 'السعر الحي' : 'Live'}</div>
                          <div className="font-bold">
                            <LivePriceReadout price={livePrice} baseClassName="text-white" />
                          </div>
                        </div>
                        <div className="text-end">
                          <div className="text-[10px] font-sans text-slate-400">{isAr ? 'الهدف' : 'Target'}</div>
                          <div className="text-emerald-400 font-bold">${formatPrice(pos.tp1)}</div>
                        </div>
                      </div>

                      <div className="space-y-1">
                        <div className="flex items-center justify-between text-[11px] font-mono tabular-nums">
                          <span className="font-sans text-slate-400">{isAr ? 'التقدم للهدف' : 'To Target'}</span>
                          <span className="text-emerald-300 font-semibold">
                            {progressPct}% · +${Math.max(0, targetNetUsd).toFixed(2)}
                          </span>
                        </div>
                        <div className="h-1.5 w-full rounded bg-[#142238] overflow-hidden">
                          <div
                            className={`h-full transition-all duration-300 ${
                              isWinning ? 'bg-emerald-500' : 'bg-amber-400'
                            }`}
                            style={{ width: `${Math.max(4, progressPct)}%` }}
                          />
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                        <div className="text-[11px] text-slate-400 font-mono truncate max-w-[200px]">
                          {pos.binanceExitOrderId &&
                          (pos.binanceExitOrderStatus === 'NEW' ||
                            pos.binanceExitOrderStatus === 'PARTIALLY_FILLED')
                            ? `Limit #${pos.binanceExitOrderId}`
                            : pos.trailingTpArmed
                              ? isAr
                                ? `تتبع القمة $${formatPrice(pos.peakProfitPrice || livePrice)}`
                                : `Trailing $${formatPrice(pos.peakProfitPrice || livePrice)}`
                              : isAr
                                ? 'مراقبة ذكية بدون وقف'
                                : 'Smart Hold'}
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
                            className="px-3.5 py-1.5 rounded-lg bg-rose-500 border border-rose-600 text-xs font-bold text-white hover:bg-rose-600 transition-colors shadow-sm disabled:opacity-50"
                          >
                            {closingId === pos.id ? (isAr ? 'جاري الإغلاق...' : 'Closing...') : isAr ? 'بيع وإغلاق فوري' : 'Sell Now'}
                          </button>
                        </div>
                      </div>
                    </article>
                  );
                })}
              </div>
            )}
          </section>

          {/* Upcoming Auto-Trades Queue */}
          <section className="rounded-2xl border border-[#1E314F] bg-gradient-to-b from-[#0C172B] to-[#08101E] p-4 sm:p-5 space-y-3.5 shadow-xl">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Crosshair className="w-4 h-4 text-sky-400" />
                <h2 className="text-sm sm:text-base font-bold text-white">
                  {isAr
                    ? `الصفقات المرشحة وربحها المتوقع (${queuedOpportunities.length})`
                    : `Upcoming Queue & Expected Profit (${queuedOpportunities.length})`}
                </h2>
              </div>
              {autoTradingStatus?.waitingEntryTarget && (
                <span className="text-[11px] font-mono tabular-nums text-sky-300">
                  {isAr ? 'القنص التالي:' : 'Sniping:'} {autoTradingStatus.waitingEntryTarget.symbol} @ $
                  {formatPrice(autoTradingStatus.waitingEntryTarget.entryPrice)}
                </span>
              )}
            </div>

            {queuedOpportunities.length === 0 ? (
              <div className="rounded-xl border border-dashed border-[#1E314F] bg-[#070E1B] px-4 py-8 text-center text-xs text-slate-400">
                {isAr
                  ? 'لا توجد مرشحات مكتملة الشروط حالياً — سيتم فرزها تلقائياً عند فحص السوق.'
                  : 'No threshold-qualified setups yet — run scan to refresh.'}
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                {queuedOpportunities.map((q) => (
                  <article
                    key={q.symbol}
                    className="rounded-xl border border-[#1E314F] bg-[#070E1C] hover:border-sky-400/50 transition-colors p-4 flex flex-col justify-between gap-3"
                  >
                    <div className="space-y-2">
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <div className="flex items-center gap-2">
                            <span className="font-mono text-sm font-bold text-white">{q.symbol}</span>
                            <span className="text-xs text-slate-600" aria-hidden="true">·</span>
                            <span className="font-mono text-xs text-sky-300">{q.timeframe}</span>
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
                                ? 'جاهزة الآن'
                                : 'Ready'
                              : isAr
                                ? `بعد ${Math.abs(q.distancePct).toFixed(2)}%`
                                : `${Math.abs(q.distancePct).toFixed(2)}%`}
                          </div>
                        </div>
                      </div>

                      <div className="grid grid-cols-2 gap-2 pt-2 border-t border-[#142238] font-mono tabular-nums text-xs">
                        <div>
                          <div className="text-[10px] font-sans text-slate-400">
                            {isAr ? 'الدخول / السعر الحي' : 'Entry / Live'}
                          </div>
                          <div className="text-slate-200 flex items-center gap-1 mt-0.5">
                            <span>${formatPrice(q.entryPrice)}</span>
                            <span className="text-slate-600">/</span>
                            <LivePriceReadout price={q.livePrice} baseClassName="text-white font-semibold" />
                          </div>
                        </div>
                        <div className="text-end">
                          <div className="text-[10px] font-sans text-slate-400">
                            {isAr ? `الربح المتوقع ($${q.orderUsd})` : `Est. Net ($${q.orderUsd})`}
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
                          className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-xs font-bold text-[#04140E] transition-colors shadow-sm disabled:opacity-50"
                        >
                          <ArrowUpRight className="w-4 h-4" />
                          <span>
                            {openingSymbol === q.symbol ? '...' : isAr ? 'دخول فوري' : 'Enter Now'}
                          </span>
                        </button>
                      )}
                    </div>
                  </article>
                ))}
              </div>
            )}
          </section>
        </main>

        {/* RAIL 2 (Left in RTL): ACTIVE STRATEGIES + SCALPING ENGINES + COMPACT SIDE WATCHLIST */}
        <aside className="space-y-4">
          {/* Active Automated Strategies Matrix */}
          <section className="rounded-2xl border border-[#1E314F] bg-gradient-to-b from-[#0C172B] to-[#08101E] overflow-hidden shadow-xl shadow-black/25">
            <div className="px-4 py-3 border-b border-[#162640] flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Crown className="w-4 h-4 text-[#F0B90B]" />
                <h2 className="text-xs font-bold text-white">
                  {isAr ? 'الاستراتيجيات المدمجة' : 'Unified Strategy Engines'}
                </h2>
              </div>
              <span className="font-mono text-[11px] font-bold text-emerald-300">
                6/6 {isAr ? 'آلي' : 'Auto'}
              </span>
            </div>

            <div className="divide-y divide-[#132036]">
              {strategyEngines.map((eng) => {
                const Icon = eng.icon;
                return (
                  <div key={eng.id} className="px-4 py-2.5 flex items-center justify-between gap-2.5">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span
                        className={`w-8 h-8 rounded-lg border flex items-center justify-center shrink-0 ${eng.wellCls}`}
                      >
                        <Icon className={`w-4 h-4 ${eng.iconCls}`} />
                      </span>
                      <div className="min-w-0">
                        <div className="text-xs font-semibold text-white truncate">
                          {isAr ? eng.titleAr : eng.titleEn}
                        </div>
                        <div className="text-[10px] font-mono text-slate-400 truncate">
                          {eng.titleEn}
                        </div>
                      </div>
                    </div>

                    <div className="text-end shrink-0 font-mono tabular-nums">
                      <span className="text-xs font-bold text-emerald-400">{eng.matches}</span>
                      <div className="text-[10px] font-sans text-slate-500">
                        {isAr ? 'مرشح' : 'hits'}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>

            <div className="px-4 py-2.5 border-t border-[#162640] bg-[#060C18] text-[11px] text-slate-400">
              {isAr
                ? 'يندمج التداول الآلي مع كل الاستراتيجيات ومركز الفرص لاقتناص أعلى جودة تلقائياً.'
                : 'Auto-Bot dynamically combines all strategy engines & Opportunity Intelligence.'}
            </div>
          </section>

          {/* Scalping Engines Controls (Interactive 3-Row Panel) */}
          <section className="rounded-2xl border border-[#1E314F] bg-gradient-to-b from-[#0C172B] to-[#08101E] overflow-hidden shadow-xl shadow-black/25">
            <div className="px-4 py-3 border-b border-[#162640] flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Zap className="w-4 h-4 text-emerald-400" />
                <h2 className="text-xs font-bold text-white">
                  {isAr ? 'محركات الاسكالبينغ السريع' : 'Scalping Engines'}
                </h2>
              </div>
              <span className="font-mono text-[11px] font-bold text-sky-300">
                {[isScalpMode, portfolio.config.pinnedScalpAutoRotate !== false, intelligentRotationEnabled].filter(Boolean).length}/3
              </span>
            </div>

            <div className="divide-y divide-[#132036] text-xs">
              <button
                type="button"
                disabled={saving}
                onClick={() =>
                  applyConfigPatch({
                    pinnedScalpEnabled: !isScalpMode,
                    autoStrategyMode: !isScalpMode ? 'scalping_strict' : 'smart_confluence',
                  })
                }
                className="w-full px-4 py-2.5 flex items-center justify-between gap-2 hover:bg-[#101E36] transition-colors text-start"
              >
                <span className="flex items-center gap-2.5 min-w-0">
                  <span className="w-7 h-7 rounded-lg bg-sky-500/15 border border-sky-400/30 flex items-center justify-center shrink-0">
                    <Crosshair className="w-3.5 h-3.5 text-sky-300" />
                  </span>
                  <span className="truncate">
                    <span className="block font-semibold text-white">
                      {isAr ? 'اسكالبينغ دقيق' : 'Strict Scalping'}
                    </span>
                    <span className="block text-[10px] font-mono text-slate-400">Strict Scalping</span>
                  </span>
                </span>
                <span
                  className={`px-2 py-0.5 rounded text-[10px] font-bold shrink-0 ${
                    isScalpMode ? 'bg-emerald-500 text-[#04140E]' : 'bg-[#162540] text-slate-400'
                  }`}
                >
                  {isScalpMode ? (isAr ? 'مفعّل' : 'ON') : isAr ? 'معطّل' : 'OFF'}
                </span>
              </button>

              <button
                type="button"
                disabled={saving}
                onClick={() =>
                  applyConfigPatch({
                    pinnedScalpAutoRotate: !(portfolio.config.pinnedScalpAutoRotate !== false),
                  })
                }
                className="w-full px-4 py-2.5 flex items-center justify-between gap-2 hover:bg-[#101E36] transition-colors text-start"
              >
                <span className="flex items-center gap-2.5 min-w-0">
                  <span className="w-7 h-7 rounded-lg bg-emerald-500/15 border border-emerald-400/30 flex items-center justify-center shrink-0">
                    <Target className="w-3.5 h-3.5 text-emerald-300" />
                  </span>
                  <span className="truncate">
                    <span className="block font-semibold text-white">
                      {isAr ? 'اختيار العملة تلقائياً' : 'Smart Auto-Select'}
                    </span>
                    <span className="block text-[10px] font-mono text-slate-400">Auto-Select Coin</span>
                  </span>
                </span>
                <span
                  className={`px-2 py-0.5 rounded text-[10px] font-bold shrink-0 ${
                    portfolio.config.pinnedScalpAutoRotate !== false
                      ? 'bg-emerald-500 text-[#04140E]'
                      : 'bg-[#162540] text-slate-400'
                  }`}
                >
                  {portfolio.config.pinnedScalpAutoRotate !== false ? (isAr ? 'مفعّل' : 'ON') : isAr ? 'معطّل' : 'OFF'}
                </span>
              </button>

              <button
                type="button"
                disabled={saving}
                onClick={() =>
                  applyConfigPatch({
                    intelligentRotationEnabled: !intelligentRotationEnabled,
                  })
                }
                className="w-full px-4 py-2.5 flex items-center justify-between gap-2 hover:bg-[#101E36] transition-colors text-start"
              >
                <span className="flex items-center gap-2.5 min-w-0">
                  <span className="w-7 h-7 rounded-lg bg-amber-500/15 border border-amber-400/30 flex items-center justify-center shrink-0">
                    <RotateCcw className="w-3.5 h-3.5 text-amber-300" />
                  </span>
                  <span className="truncate">
                    <span className="block font-semibold text-white">
                      {isAr ? 'التدوير الذكي للسيولة' : 'Smart Rotation'}
                    </span>
                    <span className="block text-[10px] font-mono text-slate-400">Liquidity Rotation</span>
                  </span>
                </span>
                <span
                  className={`px-2 py-0.5 rounded text-[10px] font-bold shrink-0 ${
                    intelligentRotationEnabled
                      ? 'bg-emerald-500 text-[#04140E]'
                      : 'bg-[#162540] text-slate-400'
                  }`}
                >
                  {intelligentRotationEnabled ? (isAr ? 'مفعّل' : 'ON') : isAr ? 'معطّل' : 'OFF'}
                </span>
              </button>
            </div>
          </section>

          {/* Compact Live Side Watchlist */}
          <section className="rounded-2xl border border-[#1E314F] bg-gradient-to-b from-[#0C172B] to-[#08101E] overflow-hidden shadow-xl shadow-black/25">
            <div className="px-4 py-3 border-b border-[#162640] flex items-center justify-between gap-2">
              <div className="min-w-0">
                <div className="flex items-center gap-1.5">
                  <Radar className="w-4 h-4 text-sky-400 shrink-0" />
                  <h2 className="text-xs font-bold text-white truncate">
                    {isAr ? 'العملات تحت المراقبة' : 'Live Watchlist'}
                  </h2>
                </div>
                <p className="text-[11px] font-mono tabular-nums text-slate-400 mt-0.5">
                  {isAr
                    ? `${monitoredWatchlist.length} من ${scannedMarketCount} مفحوصة`
                    : `${monitoredWatchlist.length} / ${scannedMarketCount} scanned`}
                </p>
              </div>
              {onTriggerScan && (
                <button
                  type="button"
                  disabled={scanningNow}
                  onClick={handleScanRefresh}
                  title={isAr ? 'تحديث المسح' : 'Refresh Scan'}
                  className="p-1.5 rounded-lg border border-[#223657] bg-[#060C18] text-slate-300 hover:text-white disabled:opacity-50"
                >
                  <RefreshCw className={`w-3.5 h-3.5 text-emerald-400 ${scanningNow ? 'animate-spin' : ''}`} />
                </button>
              )}
            </div>

            {monitoredWatchlist.length === 0 ? (
              <div className="p-4 text-center space-y-2.5">
                <p className="text-xs text-slate-400">
                  {isAr
                    ? 'اضغط «فحص السوق» لقراءة أسعار وتقييمات Binance.'
                    : 'Click Scan Now to load live Binance Spot coins.'}
                </p>
                {onTriggerScan && (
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
              <div className="divide-y divide-[#132036]">
                {monitoredWatchlist.map((coin) => {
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
                    <div
                      key={coin.symbol}
                      className="px-3.5 py-2.5 hover:bg-[#101E36] transition-colors space-y-1"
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
                        <span className="text-[10px] text-slate-400 truncate">
                          {isAr ? coin.reasonAr : coin.reasonEn}
                        </span>
                        <div className="flex items-center gap-1.5 shrink-0">
                          <div className="w-8 h-1 rounded bg-[#142238] overflow-hidden" aria-hidden="true">
                            <div
                              className={`h-full ${
                                coin.score >= currentMinScore
                                  ? 'bg-emerald-400'
                                  : coin.score >= 55
                                    ? 'bg-amber-400'
                                    : 'bg-slate-500'
                              }`}
                              style={{ width: `${Math.min(100, Math.max(8, coin.score))}%` }}
                            />
                          </div>
                          <span className="font-mono text-[10px] font-bold tabular-nums text-slate-300">
                            {coin.score}
                          </span>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        </aside>
      </div>

      {/* EXPANDABLE ADVANCED PROTECTIONS & 6 ENGINE CONTROLS */}
      {showAdvancedSettings && (
        <section className="rounded-2xl border border-[#22395D] bg-[#091222] p-5 space-y-4">
          <div className="flex items-center justify-between gap-3 border-b border-[#162640] pb-3">
            <div className="flex items-center gap-2">
              <Shield className="w-4 h-4 text-sky-400" />
              <h3 className="text-sm font-bold text-white">
                {isAr ? 'إعدادات الحماية والبيع المتقدم على Binance' : 'Advanced Protections & Execution Controls'}
              </h3>
            </div>
            <button
              type="button"
              onClick={() => setShowAdvancedSettings(false)}
              className="text-xs text-slate-400 hover:text-white"
            >
              {isAr ? 'إخفاء' : 'Hide'}
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
            {/* 1. Maker Limit Sell */}
            <div className="rounded-xl border border-[#1B2D4B] bg-[#070E1C] p-4 flex items-start justify-between gap-3">
              <div className="space-y-1">
                <div className="text-xs font-bold text-white">
                  {isAr ? '1. أمر البيع المعلق (Maker Limit Sell)' : '1. Immediate Maker Limit Sell'}
                </div>
                <p className="text-[11px] text-slate-400 leading-relaxed">
                  {isAr
                    ? 'يضع البوت أمر بيع محدد على Binance فور الشراء لالتقاط ذيول الصعود وتخفيض الرسوم.'
                    : 'Places GTC LIMIT SELL immediately after fill to capture wicks & reduce fees.'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => applyConfigPatch({ useMakerLimitExit: !useMakerLimitExit })}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold shrink-0 ${
                  useMakerLimitExit ? 'bg-emerald-500 text-[#04140E]' : 'bg-[#162235] text-slate-300'
                }`}
              >
                {useMakerLimitExit ? (isAr ? 'مفعّل' : 'ON') : isAr ? 'معطّل' : 'OFF'}
              </button>
            </div>

            {/* 2. Trailing Take Profit */}
            <div className="rounded-xl border border-[#1B2D4B] bg-[#070E1C] p-4 space-y-2.5">
              <div className="flex items-start justify-between gap-3">
                <div className="space-y-1">
                  <div className="text-xs font-bold text-white">
                    {isAr ? '2. جني الأرباح المتتبع (Trailing TP)' : '2. Trailing Take-Profit'}
                  </div>
                  <p className="text-[11px] text-slate-400 leading-relaxed">
                    {isAr
                      ? 'يترك الربح يمتد فوق الهدف ويبيع عند تراجع السعر عن القمة المسجلة.'
                      : 'Lets winners run above TP1 and exits on pullback from peak.'}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    applyConfigPatch({ trailingTakeProfitEnabled: !trailingTakeProfitEnabled })
                  }
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold shrink-0 ${
                    trailingTakeProfitEnabled
                      ? 'bg-emerald-500 text-[#04140E]'
                      : 'bg-[#162235] text-slate-300'
                  }`}
                >
                  {trailingTakeProfitEnabled ? (isAr ? 'مفعّل' : 'ON') : isAr ? 'معطّل' : 'OFF'}
                </button>
              </div>
              <div className="flex items-center justify-between gap-2 text-xs">
                <span className="text-slate-400">{isAr ? 'ارتداد التتبع %:' : 'Pullback %:'}</span>
                <input
                  type="number"
                  min={0.15}
                  max={3}
                  step={0.05}
                  value={trailingPullbackDraft}
                  onChange={(e) => setTrailingPullbackDraft(Number(e.target.value))}
                  onBlur={() =>
                    applyConfigPatch({
                      trailingTakeProfitPullbackPct: Math.max(0.15, Math.min(3, trailingPullbackDraft)),
                    })
                  }
                  className="w-24 rounded border border-[#24344D] bg-[#0B1220] px-2 py-1 font-mono text-xs text-white text-end"
                />
              </div>
            </div>

            {/* 3. Orderbook Depth Guard */}
            <div className="rounded-xl border border-[#1B2D4B] bg-[#070E1C] p-4 flex items-start justify-between gap-3">
              <div className="space-y-1">
                <div className="text-xs font-bold text-white">
                  {isAr ? '3. حارس سيولة دفتر الأوامر والانزلاق' : '3. Orderbook Depth & Slippage Guard'}
                </div>
                <p className="text-[11px] text-slate-400 leading-relaxed">
                  {isAr
                    ? 'يفحص عمق الأسعار قبل الشراء الحقيقي ويمنع الدخول إذا كان السبريد مرتفعاً.'
                    : 'Checks live L2 depth before buy to block thin-book slippage.'}
                </p>
              </div>
              <button
                type="button"
                onClick={() =>
                  applyConfigPatch({ preExecOrderbookGuardEnabled: !preExecOrderbookGuardEnabled })
                }
                className={`px-3 py-1.5 rounded-lg text-xs font-bold shrink-0 ${
                  preExecOrderbookGuardEnabled
                    ? 'bg-emerald-500 text-[#04140E]'
                    : 'bg-[#162235] text-slate-300'
                }`}
              >
                {preExecOrderbookGuardEnabled ? (isAr ? 'مفعّل' : 'ON') : isAr ? 'معطّل' : 'OFF'}
              </button>
            </div>

            {/* 4. Smart Conditional DCA */}
            <div className="rounded-xl border border-[#1B2D4B] bg-[#070E1C] p-4 space-y-2.5">
              <div className="flex items-start justify-between gap-3">
                <div className="space-y-1">
                  <div className="text-xs font-bold text-white">
                    {isAr ? '4. التعزيز الذكي للارتداد (Smart DCA)' : '4. Smart Conditional DCA'}
                  </div>
                  <p className="text-[11px] text-slate-400 leading-relaxed">
                    {isAr
                      ? 'يعزّز عند تراجع السعر فقط بعد تأكد عودة سيولة الشراء لخفض متوسط الدخول.'
                      : 'Averages down on confirmed buyer reversal when Spot Hold is active.'}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => applyConfigPatch({ smartDcaEnabled: !smartDcaEnabled })}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold shrink-0 ${
                    smartDcaEnabled ? 'bg-emerald-500 text-[#04140E]' : 'bg-[#162235] text-slate-300'
                  }`}
                >
                  {smartDcaEnabled ? (isAr ? 'مفعّل' : 'ON') : isAr ? 'معطّل' : 'OFF'}
                </button>
              </div>
              <div className="grid grid-cols-2 gap-2 text-xs">
                <label className="flex items-center justify-between gap-1 text-slate-400">
                  <span>{isAr ? 'هبوط %:' : 'Drop %:'}</span>
                  <input
                    type="number"
                    min={2}
                    max={20}
                    step={0.5}
                    value={dcaTriggerDraft}
                    onChange={(e) => setDcaTriggerDraft(Number(e.target.value))}
                    onBlur={() =>
                      applyConfigPatch({ smartDcaTriggerPct: Math.max(2, Math.min(20, dcaTriggerDraft)) })
                    }
                    className="w-16 rounded border border-[#24344D] bg-[#0B1220] px-2 py-1 font-mono text-xs text-white text-end"
                  />
                </label>
                <label className="flex items-center justify-between gap-1 text-slate-400">
                  <span>{isAr ? 'حد المرات:' : 'Max:'}</span>
                  <input
                    type="number"
                    min={0}
                    max={3}
                    step={1}
                    value={dcaMaxAddsDraft}
                    onChange={(e) => setDcaMaxAddsDraft(Number(e.target.value))}
                    onBlur={() =>
                      applyConfigPatch({ smartDcaMaxAdds: Math.max(0, Math.min(3, Math.round(dcaMaxAddsDraft))) })
                    }
                    className="w-16 rounded border border-[#24344D] bg-[#0B1220] px-2 py-1 font-mono text-xs text-white text-end"
                  />
                </label>
              </div>
            </div>

            {/* 5. Optional Stop Loss */}
            <div className="rounded-xl border border-[#1B2D4B] bg-[#070E1C] p-4 space-y-2.5">
              <div className="flex items-start justify-between gap-3">
                <div className="space-y-1">
                  <div className="text-xs font-bold text-white">
                    {isAr ? '5. وقف الخسارة (افتراضياً: بدون)' : '5. Optional Stop-Loss'}
                  </div>
                  <p className="text-[11px] text-slate-400 leading-relaxed">
                    {isAr
                      ? 'الوضع الافتراضي بدون وقف خسارة؛ يمكنك تفعيله هنا إذا أردت.'
                      : 'Default is Spot Hold without SL. Toggle if desired.'}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => applyConfigPatch({ stopLossEnabled: !stopLossEnabled })}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold shrink-0 ${
                    stopLossEnabled ? 'bg-rose-500 text-white' : 'bg-[#162235] text-slate-300'
                  }`}
                >
                  {stopLossEnabled ? (isAr ? 'مفعّل' : 'ON') : isAr ? 'بدون وقف' : 'OFF'}
                </button>
              </div>
              {stopLossEnabled && (
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="text-slate-400">{isAr ? 'نسبة وقف الخسارة %:' : 'SL %:'}</span>
                  <input
                    type="number"
                    min={0.5}
                    max={15}
                    step={0.1}
                    value={stopLossPctDraft}
                    onChange={(e) => setStopLossPctDraft(Number(e.target.value))}
                    onBlur={() =>
                      applyConfigPatch({ stopLossPct: Math.max(0.5, Math.min(15, stopLossPctDraft)) })
                    }
                    className="w-24 rounded border border-[#24344D] bg-[#0B1220] px-2 py-1 font-mono text-xs text-white text-end"
                  />
                </div>
              )}
            </div>

            {/* 6. Slots, Threshold & Pin Coin */}
            <div className="rounded-xl border border-[#1B2D4B] bg-[#070E1C] p-4 space-y-2.5 text-xs">
              <div className="font-bold text-white">
                {isAr ? '6. حدود الصفقات والحماية اليومية' : '6. Slots, Threshold & Daily Cap'}
              </div>
              <div className="grid grid-cols-2 gap-2">
                <label className="space-y-1 text-slate-400">
                  <span>{isAr ? 'أقصى صفقات مفتوحة' : 'Max Open'}</span>
                  <input
                    type="number"
                    min={1}
                    max={10}
                    value={maxOpenDraft}
                    onChange={(e) => setMaxOpenDraft(Number(e.target.value))}
                    onBlur={() =>
                      applyConfigPatch({ maxOpenPositions: Math.max(1, Math.min(10, Math.round(maxOpenDraft))) })
                    }
                    className="w-full rounded border border-[#24344D] bg-[#0B1220] px-2.5 py-1.5 font-mono text-white"
                  />
                </label>
                <label className="space-y-1 text-slate-400">
                  <span>{isAr ? 'أدنى تقييم دخول' : 'Min Score'}</span>
                  <input
                    type="number"
                    min={60}
                    max={95}
                    value={minScoreDraft}
                    onChange={(e) => setMinScoreDraft(Number(e.target.value))}
                    onBlur={() =>
                      applyConfigPatch({ minEntryScore: Math.max(60, Math.min(95, Math.round(minScoreDraft))) })
                    }
                    className="w-full rounded border border-[#24344D] bg-[#0B1220] px-2.5 py-1.5 font-mono text-white"
                  />
                </label>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <label className="space-y-1 text-slate-400">
                  <span>{isAr ? 'حد الخسارة اليومي $' : 'Daily Loss Cap $'}</span>
                  <input
                    type="number"
                    min={5}
                    max={5000}
                    value={dailyLossDraft}
                    onChange={(e) => setDailyLossDraft(Number(e.target.value))}
                    onBlur={() =>
                      applyConfigPatch({ dailyLossLimitUsd: Math.max(5, Math.min(5000, dailyLossDraft)) })
                    }
                    className="w-full rounded border border-[#24344D] bg-[#0B1220] px-2.5 py-1.5 font-mono text-white"
                  />
                </label>
                <label className="space-y-1 text-slate-400">
                  <span>{isAr ? 'تثبيت عملة (اختياري)' : 'Pin Coin (Optional)'}</span>
                  <input
                    type="text"
                    placeholder={isAr ? 'تلقائي' : 'Auto'}
                    value={pinnedSymbolDraft}
                    onChange={(e) => setPinnedSymbolDraft(e.target.value.toUpperCase())}
                    onBlur={() =>
                      applyConfigPatch({
                        pinnedScalpSymbol: pinnedSymbolDraft ? normalizeUsdtSymbol(pinnedSymbolDraft) : '',
                        pinnedScalpAutoRotate: !pinnedSymbolDraft.trim(),
                      })
                    }
                    className="w-full rounded border border-[#24344D] bg-[#0B1220] px-2.5 py-1.5 font-mono text-white"
                  />
                </label>
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                <button
                  type="button"
                  onClick={() =>
                    applyConfigPatch({ intelligentRotationEnabled: !intelligentRotationEnabled })
                  }
                  className={`text-[11px] font-semibold ${intelligentRotationEnabled ? 'text-sky-400' : 'text-slate-400'}`}
                >
                  {intelligentRotationEnabled
                    ? isAr
                      ? '✓ التدوير الذكي مفعّل'
                      : '✓ Smart Rotation ON'
                    : isAr
                      ? 'تفعيل التدوير الذكي'
                      : 'Smart Rotation Off'}
                </button>
                {!isLiveMode && (
                  <div className="flex items-center gap-2">
                    {!confirmReset ? (
                      <button
                        type="button"
                        onClick={() => setConfirmReset(true)}
                        className="inline-flex items-center gap-1 text-[11px] text-slate-400 hover:text-rose-300"
                      >
                        <RotateCcw className="w-3 h-3" />
                        <span>{isAr ? 'تصفير المحاكاة' : 'Reset Paper'}</span>
                      </button>
                    ) : (
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={async () => {
                            setConfirmReset(false);
                            await onResetPortfolio(portfolio.config.startingBalanceUsd);
                          }}
                          className="px-2 py-0.5 rounded bg-rose-500 text-white text-[11px] font-bold"
                        >
                          {isAr ? 'تأكيد' : 'Confirm'}
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmReset(false)}
                          className="px-2 py-0.5 rounded border border-[#24344D] text-[11px] text-slate-300"
                        >
                          {isAr ? 'إلغاء' : 'Cancel'}
                        </button>
                      </div>
                    )}
                  </div>
                )}
              </div>
              {!isLiveMode && (
                <div className="text-[11px] font-mono tabular-nums text-slate-500">
                  {isAr
                    ? `الخسارة اليومية: $${dailyLossUsd.toFixed(2)} / $${dailyLossLimitUsd.toFixed(0)}`
                    : `Daily loss: $${dailyLossUsd.toFixed(2)} / $${dailyLossLimitUsd.toFixed(0)}`}
                </div>
              )}
            </div>
          </div>
        </section>
      )}

      {/* 4. CLOSED TRADES LEDGER & BACKTEST LAB */}
      <section className="rounded-2xl border border-[#1E314F] bg-gradient-to-b from-[#0C172B] to-[#08101E] overflow-hidden shadow-xl">
        <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-4 border-b border-[#162640]">
          <div className="flex flex-wrap items-center gap-3">
            <div className="flex items-center gap-2">
              <BarChart3 className="w-4 h-4 text-emerald-400" />
              <h3 className="text-sm font-bold text-white">
                {isAr
                  ? `سجل الصفقات المغلقة (${filteredClosedPositions.length})`
                  : `Closed Spot Trades (${filteredClosedPositions.length})`}
              </h3>
            </div>

            <div className="flex items-center gap-1 p-1 rounded-xl border border-[#182945] bg-[#060C18]">
              {([
                { id: 'all', ar: 'الكل', en: 'All' },
                { id: 'live', ar: 'حقيقية Live', en: 'Live' },
                { id: 'scalping', ar: 'سكالبينغ', en: 'Scalp' },
                { id: 'paper', ar: 'افتراضية Paper', en: 'Paper' },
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
            {filteredClosedPositions.length > 6 && (
              <button
                type="button"
                onClick={() => setShowAllHistory((v) => !v)}
                className="px-3 py-1.5 rounded-lg border border-[#223657] text-xs font-medium text-slate-300 hover:text-white whitespace-nowrap"
              >
                {showAllHistory
                  ? isAr
                    ? 'الأحدث فقط'
                    : 'Show 6'
                  : isAr
                    ? `عرض الكل (${filteredClosedPositions.length})`
                    : `Show All (${filteredClosedPositions.length})`}
              </button>
            )}
            <button
              type="button"
              onClick={() => setShowLabDrawer((v) => !v)}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-medium transition-colors whitespace-nowrap ${
                showLabDrawer
                  ? 'border-sky-400/50 bg-sky-500/15 text-sky-300'
                  : 'border-[#223657] text-slate-300 hover:text-white'
              }`}
            >
              <FlaskConical className="w-3.5 h-3.5" />
              <span>{isAr ? 'مختبر الباك تست' : 'Backtest Lab'}</span>
            </button>
          </div>
        </div>

        {showLabDrawer && (
          <div className="p-5 border-b border-[#162640] bg-[#070E1C] space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-[1fr_140px_auto] gap-3">
              <label className="space-y-1 text-xs text-slate-400">
                <span>{isAr ? 'العملة (Spot)' : 'Pair (Spot)'}</span>
                <input
                  value={labSymbol}
                  onChange={(e) => setLabSymbol(e.target.value.toUpperCase())}
                  maxLength={20}
                  className="w-full rounded-lg border border-[#223657] bg-[#0B1220] px-3 py-2 font-mono text-sm text-white outline-none focus:border-emerald-400"
                  placeholder="BTCUSDT"
                />
              </label>
              <label className="space-y-1 text-xs text-slate-400">
                <span>{isAr ? 'الفريم' : 'Timeframe'}</span>
                <select
                  value={labTimeframe}
                  onChange={(e) => setLabTimeframe(e.target.value)}
                  className="w-full rounded-lg border border-[#223657] bg-[#0B1220] px-3 py-2 text-sm text-white"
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
                  className="w-full rounded-lg bg-[#10B981] px-4 py-2 text-sm font-bold text-[#04140E] hover:bg-[#0ea271] disabled:opacity-60"
                >
                  {labLoading ? (isAr ? 'جارٍ الاختبار...' : 'Running...') : isAr ? 'تشغيل الاختبار' : 'Run Test'}
                </button>
              </div>
            </div>
            {labError && <p className="text-xs text-rose-300">{labError}</p>}
            {labResult?.runs && (
              <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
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

        {visibleClosed.length === 0 ? (
          <div className="px-6 py-8 text-center text-xs text-slate-400">
            {isAr ? 'لا توجد صفقات منتهية ضمن هذا التصنيف بعد.' : 'No closed Spot trades in this filter yet.'}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[740px] text-xs">
              <thead>
                <tr className="border-b border-[#162640] bg-[#070E1C] text-slate-400">
                  <th className="py-3 px-5 text-start font-medium">{isAr ? 'العملة' : 'Pair'}</th>
                  <th className="py-3 px-3 text-start font-medium">{isAr ? 'النتيجة' : 'Outcome'}</th>
                  <th className="py-3 px-3 text-end font-medium">{isAr ? 'الدخول / الخروج' : 'Entry / Exit'}</th>
                  <th className="py-3 px-3 text-end font-medium">{isAr ? 'العائد %' : 'Return %'}</th>
                  <th className="py-3 px-3 text-end font-medium">{isAr ? 'الربح الصافي $' : 'Net PnL $'}</th>
                  <th className="py-3 px-5 text-end font-medium">{isAr ? 'الوقت' : 'Closed'}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#132036]">
                {visibleClosed.map((pos) => {
                  const win = pos.netPnlUsd > 0;
                  const st = getStatusLabel(pos.status, isAr);
                  return (
                    <tr key={pos.id} className="hover:bg-[#101E36] transition-colors">
                      <td className="py-3 px-5 font-mono font-bold text-white">
                        {pos.symbol} <span className="text-sky-300 font-normal">· {pos.timeframe}</span>
                        {pos.executionMode === 'live_binance' && (
                          <span className="ms-1.5 text-[10px] font-bold text-[#F0B90B]">
                            · LIVE{pos.binanceOrderId ? ` #${pos.binanceOrderId}` : ''}
                          </span>
                        )}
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
              {isAr ? 'سجل التدوير الذكي التلقائي' : 'Auto-Rotation Audit Log'}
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

      {/* SPACIOUS SETTINGS POPUP MODAL */}
      {activeSettingModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-md animate-fadeIn">
          <div
            dir={isAr ? 'rtl' : 'ltr'}
            className="w-full max-w-2xl rounded-3xl border border-sky-400/40 bg-gradient-to-b from-[#0E1A30] to-[#060D1A] p-6 sm:p-8 space-y-6 shadow-2xl shadow-sky-500/10 text-slate-100"
          >
            <div className="flex items-center justify-between border-b border-[#1E3356] pb-4">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-2xl bg-gradient-to-br from-sky-500/20 to-emerald-500/10 border border-sky-400/40 flex items-center justify-center">
                  <SlidersHorizontal className="w-5 h-5 text-sky-300" />
                </div>
                <div>
                  <h3 className="text-base sm:text-lg font-bold text-white">
                    {isAr ? 'نافذة الإعدادات الواسعة والمتطورة' : 'Spacious Advanced Settings'}
                  </h3>
                  <p className="text-xs text-slate-400">
                    {isAr ? 'تحكم دقيق وموسع في معايير التداول والاسكالبينغ الآلي' : 'Fine-tune your automated parameters'}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setActiveSettingModal(null)}
                className="w-9 h-9 rounded-xl border border-[#22385D] bg-[#0A1527] text-slate-300 hover:text-white flex items-center justify-center text-sm"
              >
                ✕
              </button>
            </div>

            <div className="space-y-5 text-xs sm:text-sm">
              <div className="rounded-2xl border border-[#1E314F] bg-[#081121] p-5 space-y-4">
                <div className="font-bold text-white flex items-center justify-between">
                  <span>{isAr ? 'حجم الصفقة المستهدف (USDT)' : 'Order Budget (USDT)'}</span>
                  <span className="font-mono text-emerald-400 text-base">${sizeUsdDraft}</span>
                </div>
                <input
                  type="range"
                  min={10}
                  max={2000}
                  step={10}
                  value={sizeUsdDraft}
                  onChange={(e) => setSizeUsdDraft(Number(e.target.value))}
                  className="w-full accent-emerald-400 cursor-pointer"
                />
                <div className="flex flex-wrap items-center gap-2 pt-1">
                  {[25, 50, 100, 250, 500, 1000].map((amt) => (
                    <button
                      key={amt}
                      type="button"
                      onClick={() => setSizeUsdDraft(amt)}
                      className={`px-3 py-1.5 rounded-xl border font-mono text-xs font-semibold ${
                        sizeUsdDraft === amt
                          ? 'border-emerald-400 bg-emerald-500/20 text-emerald-300'
                          : 'border-[#223657] bg-[#060C18] text-slate-300 hover:text-white'
                      }`}
                    >
                      ${amt}
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="rounded-2xl border border-[#1E314F] bg-[#081121] p-5 space-y-3">
                  <div className="font-bold text-white">
                    {isAr ? 'هدف الربح العادي (%)' : 'Standard Target (%)'}
                  </div>
                  <div className="flex items-center gap-3">
                    <input
                      type="number"
                      min={0.5}
                      max={20}
                      step={0.1}
                      value={targetPctDraft}
                      onChange={(e) => setTargetPctDraft(Number(e.target.value))}
                      className="w-full rounded-xl border border-[#223657] bg-[#060C18] px-3 py-2 font-mono text-base font-bold text-emerald-400 text-center"
                    />
                    <span className="font-mono text-slate-400">%</span>
                  </div>
                </div>

                <div className="rounded-2xl border border-[#1E314F] bg-[#081121] p-5 space-y-3">
                  <div className="font-bold text-white">
                    {isAr ? 'هدف الاسكالبينغ السريع (%)' : 'Scalping Target (%)'}
                  </div>
                  <div className="flex items-center gap-3">
                    <input
                      type="number"
                      min={0.35}
                      max={10}
                      step={0.05}
                      value={scalpProfitDraft}
                      onChange={(e) => setScalpProfitDraft(Number(e.target.value))}
                      className="w-full rounded-xl border border-[#223657] bg-[#060C18] px-3 py-2 font-mono text-base font-bold text-emerald-400 text-center"
                    />
                    <span className="font-mono text-slate-400">%</span>
                  </div>
                </div>
              </div>

              <div className="rounded-2xl border border-[#1E314F] bg-[#081121] p-5 space-y-3">
                <div className="font-bold text-white flex items-center justify-between">
                  <span>{isAr ? 'حد الخسارة اليومي (USDT)' : 'Daily Loss Cap (USDT)'}</span>
                  <span className="font-mono text-rose-400 text-base">${dailyLossDraft}</span>
                </div>
                <input
                  type="range"
                  min={10}
                  max={500}
                  step={10}
                  value={dailyLossDraft}
                  onChange={(e) => setDailyLossDraft(Number(e.target.value))}
                  className="w-full accent-rose-400 cursor-pointer"
                />
              </div>
            </div>

            <div className="flex items-center justify-end gap-3 pt-4 border-t border-[#1E3356]">
              <button
                type="button"
                onClick={() => setActiveSettingModal(null)}
                className="px-5 py-2.5 rounded-xl border border-[#22385D] text-xs font-semibold text-slate-300 hover:text-white"
              >
                {isAr ? 'إلغاء' : 'Cancel'}
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={async () => {
                  await handleSaveQuickInputs();
                  setActiveSettingModal(null);
                }}
                className="px-6 py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-xs font-bold text-[#04140E] shadow-lg transition-colors"
              >
                {isAr ? 'حفظ كافة التعديلات وتطبيقها' : 'Save & Apply All'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
