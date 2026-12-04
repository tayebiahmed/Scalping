import {
  Activity,
  ArrowDownRight,
  ArrowUpRight,
  BarChart3,
  CheckCircle2,
  Crosshair,
  FlaskConical,
  KeyRound,
  LineChart,
  Lock,
  Play,
  Radar,
  RefreshCw,
  Repeat,
  RotateCcw,
  Shield,
  ShieldAlert,
  SlidersHorizontal,
  Square,
  TrendingUp,
  Wallet,
  XCircle,
} from 'lucide-react';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { safeFetchJson } from '../engine/binanceClient.ts';
import { isPaperPositionOpen } from '../engine/paperTrading.ts';
import {
  evaluateConditionBasedAutoScanner,
  extractSuggestedScalpingCoins,
  extractTopStrategyOpportunities,
  normalizeUsdtSymbol,
  rankSmartAutoScalpCandidates,
  selectSingleStrongestSpotOpportunity,
  summarizeOpportunityFilterDiagnostics,
  validateAutoTradingBalanceGate,
  type AutoOpportunityFilterSummary,
  type AutoScannerStage,
} from '../engine/scalpingAuto.ts';
import type {
  BtcRegimeSnapshot,
  IntelligentRotationLog,
  Language,
  PaperAutoStrategyMode,
  PaperExecutionMode,
  PaperPortfolioConfig,
  PaperPortfolioState,
  PaperPortfolioStats,
  PaperPositionStatus,
  PaperStrategyOpportunity,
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
  topOpportunities?: PaperStrategyOpportunity[];
  suggestedScalpCoins?: SuggestedScalpCoin[];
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
      return { label: isAr ? 'مفتوحة · Spot' : 'Open · Spot', cls: 'text-sky-300' };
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

function formatModeLabel(mode: PaperAutoStrategyMode, isAr: boolean): string {
  switch (mode) {
    case 'smart_confluence':
      return isAr ? 'الاستراتيجية الشاملة (Spot)' : 'Unified Spot Master';
    case 'scalping_strict':
      return isAr ? 'سكالبينغ فائق الصرامة' : 'Strict Scalping';
    case 'pre_explosion':
      return isAr ? 'رادار ما قبل الانفجار' : 'Pre-Explosion Focus';
    case 'breakout_momentum':
      return isAr ? 'اختراق وزخم' : 'Breakout & Momentum';
  }
}

const CircularProfitLossRing: React.FC<{
  totalPnlPct: number;
  totalPnlUsd: number;
  winRatePct: number;
  wins: number;
  losses: number;
  isLiveMode: boolean;
  isAr: boolean;
}> = ({ totalPnlPct, totalPnlUsd, winRatePct, wins, losses, isLiveMode, isAr }) => {
  const totalTrades = wins + losses;
  const rOuter = 88;
  const circOuter = 2 * Math.PI * rOuter;
  const winFrac = totalTrades > 0 ? wins / totalTrades : 0;
  const lossFrac = totalTrades > 0 ? losses / totalTrades : 0;
  const winDash = winFrac * circOuter;
  const lossDash = lossFrac * circOuter;

  const rInner = 73;
  const circInner = 2 * Math.PI * rInner;
  const returnVisualPct = Math.min(100, Math.max(4, Math.abs(totalPnlPct) * 8));
  const innerDash = totalPnlPct === 0 ? 0 : (returnVisualPct / 100) * circInner;

  const isPositive = totalPnlUsd >= 0;

  return (
    <div className="flex flex-col items-center justify-center gap-4">
      <div className="relative w-52 h-52 sm:w-56 sm:h-56 shrink-0">
        <svg
          viewBox="0 0 212 212"
          className="w-full h-full -rotate-90"
          role="img"
          aria-label={isAr ? 'دائرة الأرباح والخسائر' : 'Profit and loss ring'}
        >
          <circle
            cx="106"
            cy="106"
            r={rOuter}
            fill="none"
            stroke="#152236"
            strokeWidth="12"
          />
          {totalTrades > 0 && winDash > 0 && (
            <circle
              cx="106"
              cy="106"
              r={rOuter}
              fill="none"
              stroke="#10B981"
              strokeWidth="12"
              strokeLinecap={lossDash > 0 ? 'butt' : 'round'}
              strokeDasharray={`${winDash} ${circOuter}`}
            />
          )}
          {totalTrades > 0 && lossDash > 0 && (
            <circle
              cx="106"
              cy="106"
              r={rOuter}
              fill="none"
              stroke="#EF4444"
              strokeWidth="12"
              strokeLinecap={winDash > 0 ? 'butt' : 'round'}
              strokeDasharray={`${lossDash} ${circOuter}`}
              strokeDashoffset={-winDash}
            />
          )}

          <circle
            cx="106"
            cy="106"
            r={rInner}
            fill="none"
            stroke="#0E1828"
            strokeWidth="6"
          />
          {innerDash > 0 && (
            <circle
              cx="106"
              cy="106"
              r={rInner}
              fill="none"
              stroke={isPositive ? '#34D399' : '#FB7185'}
              strokeWidth="6"
              strokeLinecap="round"
              strokeDasharray={`${innerDash} ${circInner}`}
            />
          )}
        </svg>

        <div className="absolute inset-0 flex flex-col items-center justify-center text-center px-5">
          <span className="text-[11px] font-medium text-slate-400">
            {isAr ? 'صافي العائد' : 'Net Return'}
          </span>
          <span
            className={`mt-1 font-mono text-3xl font-bold tracking-tight tabular-nums ${
              totalPnlUsd > 0
                ? 'text-emerald-400'
                : totalPnlUsd < 0
                  ? 'text-rose-400'
                  : 'text-white'
            }`}
          >
            {totalPnlPct >= 0 ? '+' : ''}
            {totalPnlPct.toFixed(2)}%
          </span>
          <span
            className={`mt-1 font-mono text-sm font-semibold tabular-nums ${
              totalPnlUsd > 0
                ? 'text-emerald-300'
                : totalPnlUsd < 0
                  ? 'text-rose-300'
                  : 'text-slate-300'
            }`}
          >
            {totalPnlUsd >= 0 ? '+' : '−'}${Math.abs(totalPnlUsd).toFixed(2)}
          </span>
          <span className="mt-2 font-mono text-[11px] tabular-nums text-slate-400">
            {isAr ? `نجاح ${winRatePct.toFixed(0)}%` : `Win ${winRatePct.toFixed(0)}%`}
          </span>
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-center gap-3 text-xs font-mono tabular-nums">
        <span className="text-emerald-400">
          {isAr ? 'رابحة' : 'Wins'}: {wins}
        </span>
        <span className="text-slate-600" aria-hidden="true">·</span>
        <span className="text-rose-400">
          {isAr ? 'خاسرة' : 'Losses'}: {losses}
        </span>
        <span className="text-slate-600" aria-hidden="true">·</span>
        <span className={isLiveMode ? 'text-[#F0B90B] font-semibold' : 'text-slate-300'}>
          {isLiveMode ? 'Binance Live Spot' : 'Spot Simulator'}
        </span>
      </div>
    </div>
  );
};

const CompactEquitySparkline: React.FC<{
  history: Array<{ ts: number; equityUsd: number }>;
  startingBalanceUsd: number;
  currentEquityUsd: number;
  isAr: boolean;
}> = ({ history, startingBalanceUsd, currentEquityUsd, isAr }) => {
  const base = startingBalanceUsd > 0 ? startingBalanceUsd : 1000;
  const points =
    history.length >= 2
      ? history
      : [
          { ts: history[0]?.ts ?? Date.now() - 60_000, equityUsd: base },
          { ts: Date.now(), equityUsd: currentEquityUsd },
        ];

  const minV = Math.min(base, ...points.map((p) => p.equityUsd));
  const maxV = Math.max(base, ...points.map((p) => p.equityUsd));
  const span = Math.max(maxV - minV, base * 0.015, 3);
  const lo = minV - span * 0.15;
  const hi = maxV + span * 0.15;

  const w = 540;
  const h = 76;
  const pad = 6;
  const coords = points.map((pt, i) => {
    const x = pad + (i / Math.max(1, points.length - 1)) * (w - pad * 2);
    const y = pad + ((hi - pt.equityUsd) / Math.max(0.0001, hi - lo)) * (h - pad * 2);
    return { x, y };
  });

  const d = coords
    .map((c, idx) => `${idx === 0 ? 'M' : 'L'} ${c.x.toFixed(1)} ${c.y.toFixed(1)}`)
    .join(' ');
  const positive = currentEquityUsd >= base;
  const stroke = positive ? '#10B981' : '#EF4444';

  return (
    <div className="pt-4 border-t border-[#182436] space-y-2">
      <div className="flex items-center justify-between text-[11px] text-slate-400">
        <span>{isAr ? 'مسار نمو المحفظة' : 'Portfolio Equity Trend'}</span>
        <span className="font-mono tabular-nums text-slate-300">
          ${base.toFixed(0)} → ${currentEquityUsd.toFixed(2)}
        </span>
      </div>
      <svg
        viewBox={`0 0 ${w} ${h}`}
        preserveAspectRatio="none"
        className="w-full h-14 rounded-lg bg-[#070D17] border border-[#142033]"
        aria-hidden="true"
      >
        <path
          d={d}
          fill="none"
          stroke={stroke}
          strokeWidth="2.2"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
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
}) => {
  const isAr = lang === 'ar';
  const [confirmReset, setConfirmReset] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [armedCloseId, setArmedCloseId] = useState<string | null>(null);
  const [openingSymbol, setOpeningSymbol] = useState<string | null>(null);
  const [armedBuySymbol, setArmedBuySymbol] = useState<string | null>(null);
  const [actionMsg, setActionMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [scanningNow, setScanningNow] = useState(false);
  const [refreshingBinance, setRefreshingBinance] = useState(false);
  const [showSettingsDrawer, setShowSettingsDrawer] = useState(false);
  const [workspaceTab, setWorkspaceTab] = useState<'general' | 'scalping'>(() =>
    portfolio.config.pinnedScalpEnabled ? 'scalping' : 'general'
  );
  const [showAllHistory, setShowAllHistory] = useState(false);
  const [historyFilter, setHistoryFilter] = useState<'all' | 'live' | 'scalping' | 'paper'>('all');
  const [showLabDrawer, setShowLabDrawer] = useState(false);
  const [showApiKeyModal, setShowApiKeyModal] = useState(false);

  const [amountDraft, setAmountDraft] = useState(portfolio.config.positionSizeUsd ?? 100);
  const [maxSingleOrderDraft, setMaxSingleOrderDraft] = useState(
    portfolio.config.maxSingleOrderUsd ?? 250
  );
  const [dailyLossDraft, setDailyLossDraft] = useState(
    portfolio.config.dailyLossLimitUsd ?? 50
  );
  const [balanceDraft, setBalanceDraft] = useState(portfolio.config.startingBalanceUsd ?? 1000);
  const [feeDraft, setFeeDraft] = useState(portfolio.config.feePct ?? 0.1);
  const [targetDraft, setTargetDraft] = useState(portfolio.config.targetProfitPct ?? 2);
  const [stopDraft, setStopDraft] = useState(portfolio.config.stopLossPct ?? 1.5);
  const [maxOpenDraft, setMaxOpenDraft] = useState(portfolio.config.maxOpenPositions ?? 1);
  const [minScoreDraft, setMinScoreDraft] = useState(portfolio.config.minEntryScore ?? 72);
  const [lossCooldownDraft, setLossCooldownDraft] = useState(
    portfolio.config.lossCooldownMinutes ?? 15
  );
  const [pinnedSymbolDraft, setPinnedSymbolDraft] = useState(
    portfolio.config.pinnedScalpSymbol || ''
  );
  const [pinnedProfitDraft, setPinnedProfitDraft] = useState(
    portfolio.config.pinnedScalpProfitPct ?? 1.2
  );
  const pinnedDraftEditedRef = useRef(false);

  // Real-time balance transition indicator after each winning or losing paper trade
  const [recentBalanceFlash, setRecentBalanceFlash] = useState<{
    symbol: string;
    deltaUsd: number;
    prevBalanceUsd: number;
    nextBalanceUsd: number;
    isWin: boolean;
    settledAt: number;
  } | null>(null);
  const prevClosedCountRef = useRef<number | null>(null);
  const prevCashBalanceRef = useRef<number | null>(null);

  // Sync draft inputs when server updates config asynchronously
  useEffect(() => {
    setAmountDraft(portfolio.config.positionSizeUsd ?? 100);
    setMaxSingleOrderDraft(portfolio.config.maxSingleOrderUsd ?? 250);
    setDailyLossDraft(portfolio.config.dailyLossLimitUsd ?? 50);
    setBalanceDraft(portfolio.config.startingBalanceUsd ?? 1000);
    setFeeDraft(portfolio.config.feePct ?? 0.1);
    setTargetDraft(portfolio.config.targetProfitPct ?? 2);
    setStopDraft(portfolio.config.stopLossPct ?? 1.5);
    setMaxOpenDraft(portfolio.config.maxOpenPositions ?? 1);
    setMinScoreDraft(portfolio.config.minEntryScore ?? 72);
    setLossCooldownDraft(portfolio.config.lossCooldownMinutes ?? 15);
    if (portfolio.config.pinnedScalpSymbol) {
      setPinnedSymbolDraft(portfolio.config.pinnedScalpSymbol);
    }
    if (typeof portfolio.config.pinnedScalpProfitPct === 'number') {
      setPinnedProfitDraft(portfolio.config.pinnedScalpProfitPct);
    }
  }, [portfolio.config]);

  const [labSymbol, setLabSymbol] = useState('BTCUSDT');
  const [labTimeframe, setLabTimeframe] = useState('all');
  const [labLoading, setLabLoading] = useState(false);
  const [labError, setLabError] = useState('');
  const [labResult, setLabResult] = useState<any>(null);

  const executionMode: PaperExecutionMode =
    portfolio.config.executionMode === 'live_binance' ? 'live_binance' : 'paper';
  const isLiveMode = executionMode === 'live_binance';

  const currentMode: PaperAutoStrategyMode =
    portfolio.config.autoStrategyMode ||
    autoTradingStatus?.autoStrategyMode ||
    'smart_confluence';
  const currentMinScore =
    portfolio.config.minEntryScore ?? autoTradingStatus?.minEntryScore ?? 72;

  const stopLossEnabled = Boolean(portfolio.config.stopLossEnabled);
  const trailingEnabled = portfolio.config.trailingStopEnabled !== false;
  const respectBtcGuard = portfolio.config.respectBtcGuard !== false;
  const adaptiveEnabled = portfolio.config.useAdaptiveTargets !== false;
  const intelligentRotationEnabled = Boolean(portfolio.config.intelligentRotationEnabled);

  const effectiveBtcRegime = btcRegime ?? autoTradingStatus?.btcRegime ?? null;

  const openPositions = useMemo(
    () =>
      portfolio.positions
        .filter((p) => isPaperPositionOpen(p.status))
        .sort((a, b) => b.openedAt - a.openedAt),
    [portfolio.positions]
  );

  const openScalpPositions = useMemo(
    () =>
      openPositions.filter((p) => (p.stageAtEntry || '').toUpperCase().includes('PINNED_SCALP')),
    [openPositions]
  );

  const openGeneralPositions = useMemo(
    () =>
      openPositions.filter((p) => !(p.stageAtEntry || '').toUpperCase().includes('PINNED_SCALP')),
    [openPositions]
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

  const liveClosedSummary = useMemo(() => {
    const liveTrades = portfolio.positions.filter((p) => p.executionMode === 'live_binance');
    const closed = liveTrades.filter((p) => !isPaperPositionOpen(p.status));
    const open = liveTrades.filter((p) => isPaperPositionOpen(p.status));
    const pnl = liveTrades.reduce((s, p) => s + p.netPnlUsd, 0);
    return { total: liveTrades.length, closed: closed.length, open: open.length, pnl };
  }, [portfolio.positions]);

  const dailyLossLimitUsd =
    autoTradingStatus?.dailyLossLimitUsd ?? portfolio.config.dailyLossLimitUsd ?? 50;
  const dailyLossUsd = useMemo(() => {
    if (typeof autoTradingStatus?.dailyLossUsd === 'number') {
      return autoTradingStatus.dailyLossUsd;
    }
    const d = new Date();
    d.setUTCHours(0, 0, 0, 0);
    const start = d.getTime();
    return Number(
      portfolio.positions
        .reduce((sum, p) => {
          if (p.executionMode !== 'live_binance' || isPaperPositionOpen(p.status)) return sum;
          const closedAt = p.closedAt || p.updatedAt || 0;
          return closedAt >= start && p.netPnlUsd < 0 ? sum + Math.abs(p.netPnlUsd) : sum;
        }, 0)
        .toFixed(2)
    );
  }, [autoTradingStatus?.dailyLossUsd, portfolio.positions]);

  const rankedOpportunities = useMemo<PaperStrategyOpportunity[]>(() => {
    const serverList = autoTradingStatus?.topOpportunities ?? [];
    if (serverList.length >= 2) {
      return serverList.slice(0, 6);
    }
    const feePct = portfolio.config.feePct ?? 0.1;
    if (scanResults.length > 0) {
      const openSymbols = new Set(openPositions.map((p) => p.symbol));
      const extracted = extractTopStrategyOpportunities(scanResults, {
        mode: currentMode,
        minScore: currentMinScore,
        feePct,
        openSymbols,
        btcRegime: btcRegime ?? null,
        respectBtcGuard,
        limit: 6,
      });
      if (extracted.length > 0) return extracted;
      const single = selectSingleStrongestSpotOpportunity(scanResults, {
        mode: currentMode,
        minScore: currentMinScore,
        feePct,
        openSymbols,
        btcRegime: btcRegime ?? null,
        respectBtcGuard,
      });
      return single ? [single] : serverList;
    }
    return serverList;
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

  const filterSummary = useMemo(() => {
    if (autoTradingStatus?.filterSummary) return autoTradingStatus.filterSummary;
    if (scanResults.length === 0) return null;
    const openSymbols = new Set(openPositions.map((p) => p.symbol));
    const full = extractTopStrategyOpportunities(scanResults, {
      mode: currentMode,
      minScore: currentMinScore,
      feePct: portfolio.config.feePct ?? 0.1,
      openSymbols,
      btcRegime: btcRegime ?? null,
      respectBtcGuard,
      limit: 24,
    });
    return summarizeOpportunityFilterDiagnostics(full);
  }, [
    autoTradingStatus?.filterSummary,
    scanResults,
    openPositions,
    currentMode,
    currentMinScore,
    portfolio.config.feePct,
    btcRegime,
    respectBtcGuard,
  ]);

  const strongestOpportunity = rankedOpportunities[0] ?? null;
  const runnerUpOpportunities = rankedOpportunities.slice(1, 5);

  const suggestedScalpCoins = useMemo<SuggestedScalpCoin[]>(() => {
    const serverSuggested = autoTradingStatus?.suggestedScalpCoins;
    if (serverSuggested && serverSuggested.length > 0) {
      return serverSuggested;
    }
    if (scanResults.length > 0) {
      return extractSuggestedScalpingCoins(scanResults, {
        feePct: portfolio.config.feePct ?? 0.1,
        limit: 8,
      });
    }
    return [];
  }, [autoTradingStatus?.suggestedScalpCoins, scanResults, portfolio.config.feePct]);

  const activeScalpTargetPct =
    Number.isFinite(pinnedProfitDraft) && pinnedProfitDraft >= 0.3
      ? pinnedProfitDraft
      : portfolio.config.pinnedScalpProfitPct ?? 1.2;

  const smartScalpCandidates = useMemo(() => {
    const serverSmart = autoTradingStatus?.smartScalpCandidates;
    if (
      serverSmart &&
      serverSmart.length > 0 &&
      Math.abs((serverSmart[0]?.targetProfitPct ?? activeScalpTargetPct) - activeScalpTargetPct) < 0.05
    ) {
      return serverSmart;
    }
    if (scanResults.length > 0) {
      const openSymbols = new Set(openPositions.map((p) => p.symbol));
      return rankSmartAutoScalpCandidates(scanResults, {
        feePct: portfolio.config.feePct ?? 0.1,
        minScore: Math.max(58, currentMinScore - 6),
        targetProfitPct: activeScalpTargetPct,
        openSymbols,
        btcRegime: btcRegime ?? null,
        respectBtcGuard,
        limit: 6,
      }).map((c) => ({
        symbol: c.symbol,
        baseAsset: c.baseAsset,
        timeframe: c.timeframe,
        smartScore: c.smartScore,
        intelScore: c.intelScore,
        scalpScore: c.scalpScore,
        strategyKey: c.strategyKey,
        strategyLabelAr: c.strategyLabelAr,
        strategyLabelEn: c.strategyLabelEn,
        alignedStrategiesCount: c.alignedStrategiesCount,
        pillarsPassed: c.pillarsPassed,
        pillarsTotal: c.pillarsTotal,
        eligibleForIntelligence: c.eligibleForIntelligence,
        price: c.price,
        entryPrice: c.entryPrice,
        suggestedProfitPct: c.suggestedProfitPct,
        targetProfitPct: c.targetProfitPct,
        projectedMovePct: c.projectedMovePct,
        selectionTier: c.selectionTier,
        reasonAr: c.reasonAr,
        reasonEn: c.reasonEn,
      }));
    }
    return serverSmart ?? [];
  }, [
    autoTradingStatus?.smartScalpCandidates,
    activeScalpTargetPct,
    scanResults,
    openPositions,
    portfolio.config.feePct,
    currentMinScore,
    btcRegime,
    respectBtcGuard,
  ]);

  const balanceGateStatus = useMemo(
    () =>
      validateAutoTradingBalanceGate({
        executionMode,
        positionSizeUsd: portfolio.config.positionSizeUsd,
        maxSingleOrderUsd: portfolio.config.maxSingleOrderUsd,
        paperCashBalanceUsd: portfolio.cashBalanceUsd,
        binanceConfigured: binanceSpotStatus?.configured,
        binanceCanTrade: binanceSpotStatus?.canTrade,
        binanceUsdtFreeBalance: binanceSpotStatus?.usdtFreeBalance,
      }),
    [
      executionMode,
      portfolio.config.positionSizeUsd,
      portfolio.config.maxSingleOrderUsd,
      portfolio.cashBalanceUsd,
      binanceSpotStatus?.configured,
      binanceSpotStatus?.canTrade,
      binanceSpotStatus?.usdtFreeBalance,
    ]
  );

  const conditionScannerStatus = useMemo(() => {
    const srv = autoTradingStatus?.conditionScanner;
    const desiredTarget =
      workspaceTab === 'scalping'
        ? activeScalpTargetPct
        : portfolio.config.targetProfitPct ?? 2;
    if (
      srv &&
      srv.strategyThreshold === currentMinScore &&
      (scanResults.length === 0 || srv.balanceConfirmed === balanceGateStatus.ok)
    ) {
      return srv;
    }
    const openSymbols = new Set(openPositions.map((p) => p.symbol));
    const res = evaluateConditionBasedAutoScanner({
      balance: {
        executionMode,
        positionSizeUsd: portfolio.config.positionSizeUsd,
        maxSingleOrderUsd: portfolio.config.maxSingleOrderUsd,
        paperCashBalanceUsd: portfolio.cashBalanceUsd,
        binanceConfigured: binanceSpotStatus?.configured,
        binanceCanTrade: binanceSpotStatus?.canTrade,
        binanceUsdtFreeBalance: binanceSpotStatus?.usdtFreeBalance,
      },
      results: scanResults,
      strategyThreshold: currentMinScore,
      targetProfitPct: desiredTarget,
      feePct: portfolio.config.feePct ?? 0.1,
      openSymbols,
      btcRegime: effectiveBtcRegime as BtcRegimeSnapshot | null,
      respectBtcGuard,
      pinnedSymbol:
        workspaceTab === 'scalping' && portfolio.config.pinnedScalpAutoRotate === false
          ? portfolio.config.pinnedScalpSymbol || undefined
          : undefined,
    });
    return {
      stage: res.stage,
      shouldExecute: res.shouldExecute,
      balanceConfirmed: res.balanceConfirmed,
      availableUsdt: res.availableUsdt,
      requiredOrderUsd: res.requiredOrderUsd,
      strategyThreshold: res.strategyThreshold,
      thresholdMetCount: res.thresholdMetCount,
      targetSymbol: res.targetSymbol,
      livePrice: res.livePrice,
      optimalEntryPrice: res.optimalEntryPrice,
      distancePct: res.distancePct,
      candidateScore: res.candidateScore,
      snipeState: res.sniper?.snipeState ?? null,
      reasonAr: res.reasonAr,
      reasonEn: res.reasonEn,
    };
  }, [
    autoTradingStatus?.conditionScanner,
    workspaceTab,
    activeScalpTargetPct,
    portfolio.config.targetProfitPct,
    portfolio.config.positionSizeUsd,
    portfolio.config.maxSingleOrderUsd,
    portfolio.config.feePct,
    portfolio.config.pinnedScalpAutoRotate,
    portfolio.config.pinnedScalpSymbol,
    portfolio.cashBalanceUsd,
    currentMinScore,
    scanResults,
    balanceGateStatus.ok,
    openPositions,
    executionMode,
    binanceSpotStatus?.configured,
    binanceSpotStatus?.canTrade,
    binanceSpotStatus?.usdtFreeBalance,
    effectiveBtcRegime,
    respectBtcGuard,
  ]);

  const thresholdPresets = [65, 70, 72, 76, 80];

  const renderConditionScannerStrip = () => {
    const cs = conditionScannerStatus;
    const waitTarget = autoTradingStatus?.waitingEntryTarget;
    const entryLive = waitTarget?.livePrice ?? cs.livePrice;
    const entryOptimal = waitTarget?.entryPrice ?? cs.optimalEntryPrice;
    const entryDist = waitTarget?.distancePct ?? cs.distancePct;
    const entrySymbol = waitTarget?.symbol ?? cs.targetSymbol;

    return (
      <div className="rounded-lg border border-[#162235] bg-[#070D17] p-3.5 space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-xs font-bold text-slate-200">
            <Radar className="w-3.5 h-3.5 text-sky-400 shrink-0" />
            <span>
              {isAr
                ? 'الماسح الشرطي التلقائي (Condition-Based Auto-Scanner)'
                : 'Condition-Based Auto-Scanner'}
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
            <span className="text-slate-400">
              {isAr ? 'عتبة الاستراتيجية:' : 'Threshold:'}
            </span>
            {thresholdPresets.map((score) => (
              <button
                key={score}
                type="button"
                onClick={() => {
                  setMinScoreDraft(score);
                  void applyConfigUpdate({ minEntryScore: score });
                }}
                className={`px-2 py-0.5 rounded font-mono font-semibold border transition-colors tabular-nums ${
                  currentMinScore === score
                    ? 'border-sky-400/60 bg-sky-500/15 text-sky-200'
                    : 'border-[#182436] bg-[#0B1220] text-slate-400 hover:text-slate-200'
                }`}
              >
                {score}+
              </button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5 text-xs">
          {/* Gate 1: Balance Confirmation */}
          <div className="rounded-md border border-[#142033] bg-[#0B1220] px-3 py-2 flex items-center justify-between gap-2">
            <div>
              <div className="text-[10px] text-slate-400">
                {isAr ? '1. تأكيد رصيد USDT' : '1. USDT Balance'}
              </div>
              <div
                className={`font-mono text-xs font-bold tabular-nums mt-0.5 ${
                  cs.balanceConfirmed ? 'text-emerald-400' : 'text-rose-400'
                }`}
              >
                {cs.balanceConfirmed
                  ? isAr
                    ? `مؤكد ($${(cs.availableUsdt ?? balanceGateStatus.availableBalanceUsd ?? 0).toFixed(2)})`
                    : `Confirmed ($${(cs.availableUsdt ?? balanceGateStatus.availableBalanceUsd ?? 0).toFixed(2)})`
                  : isAr
                    ? `غير متاح ($${(cs.availableUsdt ?? 0).toFixed(2)} / $${cs.requiredOrderUsd.toFixed(0)})`
                    : `Required ($${(cs.availableUsdt ?? 0).toFixed(2)} / $${cs.requiredOrderUsd.toFixed(0)})`}
              </div>
            </div>
            {cs.balanceConfirmed ? (
              <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
            ) : (
              <Lock className="w-4 h-4 text-rose-400 shrink-0" />
            )}
          </div>

          {/* Gate 2: Strategy Threshold */}
          <div className="rounded-md border border-[#142033] bg-[#0B1220] px-3 py-2 flex items-center justify-between gap-2">
            <div className="min-w-0">
              <div className="text-[10px] text-slate-400">
                {isAr
                  ? `2. تحليل الاستراتيجية (≥ ${cs.strategyThreshold})`
                  : `2. Strategy Threshold (≥ ${cs.strategyThreshold})`}
              </div>
              <div
                className={`font-mono text-xs font-bold tabular-nums mt-0.5 truncate ${
                  cs.thresholdMetCount > 0 ? 'text-sky-300' : 'text-amber-300'
                }`}
              >
                {cs.thresholdMetCount > 0
                  ? `${entrySymbol ?? ''} · ${cs.candidateScore ?? cs.strategyThreshold}/100 (${cs.thresholdMetCount})`
                  : isAr
                    ? `مراقبة ${scanResults.length} عملة...`
                    : `Scanning ${scanResults.length} coins...`}
              </div>
            </div>
            <BarChart3
              className={`w-4 h-4 shrink-0 ${
                cs.thresholdMetCount > 0 ? 'text-sky-400' : 'text-amber-400'
              }`}
            />
          </div>

          {/* Gate 3: Optimal Entry Wait */}
          <div className="rounded-md border border-[#142033] bg-[#0B1220] px-3 py-2 flex items-center justify-between gap-2">
            <div className="min-w-0">
              <div className="text-[10px] text-slate-400">
                {isAr ? '3. انتظار نقطة الدخول المثالية' : '3. Optimal Entry Gate'}
              </div>
              <div
                className={`font-mono text-xs font-bold tabular-nums mt-0.5 truncate ${
                  cs.stage === 'ready_to_execute'
                    ? 'text-emerald-400'
                    : cs.stage === 'waiting_optimal_entry'
                      ? 'text-amber-300'
                      : 'text-slate-400'
                }`}
              >
                {cs.stage === 'ready_to_execute' && entrySymbol
                  ? isAr
                    ? `جاهز للتنفيذ: ${entrySymbol}`
                    : `Entry Ready: ${entrySymbol}`
                  : cs.stage === 'waiting_optimal_entry' && entrySymbol && entryOptimal && entryLive
                    ? `${entrySymbol}: $${formatPrice(entryLive)} → $${formatPrice(entryOptimal)} (${entryDist !== null && entryDist !== undefined ? `${entryDist >= 0 ? '+' : ''}${entryDist.toFixed(2)}%` : ''})`
                    : cs.stage === 'blocked_no_balance'
                      ? isAr
                        ? 'معلق — بانتظار الرصيد'
                        : 'Hold — No Balance'
                      : isAr
                        ? 'لا شراء عشوائي — بانتظار تأهل عملة'
                        : 'No Blind Market Buy — Standby'}
              </div>
            </div>
            <Crosshair
              className={`w-4 h-4 shrink-0 ${
                cs.stage === 'ready_to_execute'
                  ? 'text-emerald-400'
                  : cs.stage === 'waiting_optimal_entry'
                    ? 'text-amber-300'
                    : 'text-slate-500'
              }`}
            />
          </div>
        </div>
      </div>
    );
  };

  // Auto-align draft with Smart Algorithm + Opportunity Intelligence leader when auto-select is enabled
  useEffect(() => {
    const autoSelectOn = portfolio.config.pinnedScalpAutoRotate !== false;
    const smartLeader = smartScalpCandidates[0]?.symbol || suggestedScalpCoins[0]?.symbol || '';
    if (
      autoSelectOn &&
      !pinnedDraftEditedRef.current &&
      smartLeader &&
      (!portfolio.config.pinnedScalpSymbol || portfolio.config.pinnedScalpSymbol !== pinnedSymbolDraft)
    ) {
      setPinnedSymbolDraft(portfolio.config.pinnedScalpSymbol || smartLeader);
    }
  }, [
    smartScalpCandidates,
    suggestedScalpCoins,
    portfolio.config.pinnedScalpAutoRotate,
    portfolio.config.pinnedScalpSymbol,
    pinnedSymbolDraft,
  ]);

  const closedPaperPositionsChronological = useMemo(
    () =>
      portfolio.positions
        .filter((p) => !isPaperPositionOpen(p.status) && p.executionMode !== 'live_binance')
        .sort((a, b) => (a.closedAt || a.updatedAt) - (b.closedAt || b.updatedAt)),
    [portfolio.positions]
  );

  // Detect real-time balance transitions immediately upon trade close
  useEffect(() => {
    const currentClosedCount = closedPaperPositionsChronological.length;
    const currentCash = Number(portfolio.cashBalanceUsd.toFixed(2));
    if (prevClosedCountRef.current !== null && currentClosedCount > prevClosedCountRef.current) {
      const latest = closedPaperPositionsChronological[closedPaperPositionsChronological.length - 1];
      if (latest) {
        const deltaUsd = Number(latest.netPnlUsd.toFixed(2));
        const prevBal = prevCashBalanceRef.current ?? Number((currentCash - deltaUsd).toFixed(2));
        setRecentBalanceFlash({
          symbol: latest.symbol,
          deltaUsd,
          prevBalanceUsd: prevBal,
          nextBalanceUsd: currentCash,
          isWin: deltaUsd > 0,
          settledAt: Date.now(),
        });
      }
    }
    prevClosedCountRef.current = currentClosedCount;
    prevCashBalanceRef.current = currentCash;
  }, [closedPaperPositionsChronological, portfolio.cashBalanceUsd]);

  const pinnedScalpActive = Boolean(
    portfolio.config.pinnedScalpEnabled && portfolio.config.pinnedScalpSymbol
  );
  const normalizedPinnedDraft = normalizeUsdtSymbol(pinnedSymbolDraft);
  const pinnedCoinLiveInfo = useMemo(() => {
    const sym = normalizedPinnedDraft;
    if (!sym) return null;
    const fromScan = scanResults.find((r) => r.symbol === sym);
    if (fromScan) {
      return {
        symbol: fromScan.symbol,
        price: fromScan.price,
        changePct: fromScan.priceChangePercent,
        rsi: fromScan.primaryIndicators?.rsi ?? 50,
        takerBuyPct: fromScan.ignition?.takerBuyPct ?? 50,
        timeframe: fromScan.scalping?.timeframe || '5m',
      };
    }
    const fromSuggested = suggestedScalpCoins.find((c) => c.symbol === sym);
    if (fromSuggested) {
      return {
        symbol: fromSuggested.symbol,
        price: fromSuggested.price,
        changePct: fromSuggested.priceChangePercent,
        rsi: fromSuggested.rsi,
        takerBuyPct: fromSuggested.takerBuyPct,
        timeframe: fromSuggested.timeframe,
      };
    }
    return null;
  }, [normalizedPinnedDraft, scanResults, suggestedScalpCoins]);

  const pinnedCoinCycleStats = useMemo(() => {
    const sym = portfolio.config.pinnedScalpSymbol || normalizedPinnedDraft;
    if (!sym) return { total: 0, wins: 0, openNow: false };
    const matching = portfolio.positions.filter(
      (p) => p.symbol === sym && p.stageAtEntry.toUpperCase().includes('PINNED_SCALP')
    );
    const closed = matching.filter((p) => !isPaperPositionOpen(p.status));
    const wins = closed.filter((p) => p.netPnlUsd > 0).length;
    const openNow = openPositions.some((p) => p.symbol === sym);
    return { total: closed.length, wins, openNow };
  }, [portfolio.config.pinnedScalpSymbol, normalizedPinnedDraft, portfolio.positions, openPositions]);

  const applyConfigUpdate = async (patch: Partial<PaperPortfolioConfig>): Promise<boolean> => {
    setActionMsg(null);
    const res = await onUpdateConfig(patch);
    if (res && !res.ok && res.error) {
      setActionMsg({ ok: false, text: res.error });
      return false;
    }
    return true;
  };

  const handleClose = async (id: string, isReal: boolean) => {
    if (isReal && armedCloseId !== id) {
      setArmedCloseId(id);
      return;
    }
    setArmedCloseId(null);
    setBusyId(id);
    setActionMsg(null);
    try {
      const res = await onClosePosition(id);
      if (res && !res.ok && res.error) {
        setActionMsg({ ok: false, text: res.error });
      }
    } finally {
      setBusyId(null);
    }
  };

  const handleManualOpenOpp = async (opp: PaperStrategyOpportunity) => {
    if (!onOpenOpportunity) return;
    if (isLiveMode && armedBuySymbol !== opp.symbol) {
      setArmedBuySymbol(opp.symbol);
      return;
    }
    setArmedBuySymbol(null);
    setOpeningSymbol(opp.symbol);
    setActionMsg(null);
    try {
      const res = await onOpenOpportunity(opp);
      if (res.ok) {
        setActionMsg({
          ok: true,
          text: isLiveMode
            ? isAr
              ? `تم تنفيذ شراء ماركت حقيقي Spot لـ ${opp.symbol} (${opp.strategyLabelAr})`
              : `Executed Live Binance Spot MARKET BUY for ${opp.symbol}`
            : isAr
              ? `تم دخول صفقة Spot تجريبية لـ ${opp.symbol} (${opp.strategyLabelAr})`
              : `Opened Spot trade for ${opp.symbol} (${opp.strategyLabelEn})`,
        });
      } else {
        setActionMsg({
          ok: false,
          text: res.error || (isAr ? 'تعذر فتح الصفقة' : 'Failed to open Spot trade'),
        });
      }
    } finally {
      setOpeningSymbol(null);
    }
  };

  const handleScanNow = async () => {
    if (!onTriggerScan) return;
    setScanningNow(true);
    try {
      await onTriggerScan();
    } finally {
      setScanningNow(false);
    }
  };

  const handleRefreshBinance = async () => {
    if (!onRefreshBinanceStatus) return;
    setRefreshingBinance(true);
    try {
      await onRefreshBinanceStatus(true);
    } finally {
      setRefreshingBinance(false);
    }
  };

  const runStrategyLab = async () => {
    setLabLoading(true);
    setLabError('');
    try {
      const response = await safeFetchJson<any>('/api/admin/strategy-lab/run', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          symbol: labSymbol.trim().toUpperCase(),
          timeframe: labTimeframe,
          lookbackBars: 1000,
        }),
      });
      if (!response.ok || !response.data?.ok) {
        throw new Error(response.data?.error || response.error || 'تعذر تشغيل الاختبار');
      }
      setLabResult(response.data);
    } catch (error) {
      setLabError(error instanceof Error ? error.message : 'تعذر تشغيل الاختبار');
    } finally {
      setLabLoading(false);
    }
  };

  const visibleClosed = showAllHistory
    ? filteredClosedPositions.slice(0, 50)
    : filteredClosedPositions.slice(0, 5);

  const effectiveOrderUsd = Math.min(
    portfolio.config.positionSizeUsd ?? 100,
    portfolio.config.maxSingleOrderUsd ?? 250
  );
  const dailyLossPct = Math.min(
    100,
    dailyLossLimitUsd > 0 ? Math.round((dailyLossUsd / dailyLossLimitUsd) * 100) : 0
  );
  const isDailyLossHit = Boolean(autoTradingStatus?.dailyLossTriggered) || dailyLossUsd >= dailyLossLimitUsd;

  const generalAutoActive = Boolean(
    portfolio.config.autoTradingEnabled && !portfolio.config.pinnedScalpEnabled
  );
  const scalpAutoActive = Boolean(
    portfolio.config.autoTradingEnabled && pinnedScalpActive
  );

  const strategyModes: Array<{ id: PaperAutoStrategyMode; ar: string; en: string }> = [
    { id: 'smart_confluence', ar: 'الاستراتيجية الشاملة', en: 'Unified Master' },
    { id: 'scalping_strict', ar: 'سكالبينغ صارم', en: 'Strict Scalp' },
    { id: 'pre_explosion', ar: 'ما قبل الانفجار', en: 'Pre-Explosion' },
    { id: 'breakout_momentum', ar: 'اختراق وزخم', en: 'Breakout & Mom.' },
  ];

  const renderPositionCard = (pos: PaperPortfolioState['positions'][number]) => {
    const st = getStatusLabel(pos.status, isAr);
    const profitable = pos.netPnlUsd >= 0;
    const isReal = pos.executionMode === 'live_binance';
    const hasStop = pos.currentStopLoss > 0;
    const isStopSecured = hasStop && pos.currentStopLoss >= pos.entryPrice;
    const isPinnedScalpPos = (pos.stageAtEntry || '').toUpperCase().includes('PINNED_SCALP');
    const lowerBound = hasStop
      ? pos.currentStopLoss
      : pos.entryPrice * (1 - Math.max(0.02, ((pos.tp1 - pos.entryPrice) / pos.entryPrice) * 1.5));
    const span = Math.max(pos.tp1 - lowerBound, 1e-9);
    const progressPct = Math.max(
      0,
      Math.min(100, ((pos.currentPrice - lowerBound) / span) * 100)
    );
    const entryMarkPct = Math.max(
      6,
      Math.min(94, ((pos.entryPrice - lowerBound) / span) * 100)
    );

    return (
      <article
        key={pos.id}
        className={`rounded-xl border p-5 space-y-4 transition-colors ${
          isReal
            ? 'border-[#F0B90B]/40 bg-[#070D17]'
            : 'border-[#162235] bg-[#070D17]'
        }`}
      >
        <div className="flex items-start justify-between gap-3">
          <div className="space-y-1 min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h4 className="font-mono text-lg font-bold text-white tracking-tight">
                {pos.symbol}
              </h4>
              <span className="text-xs font-mono text-sky-300">· {pos.timeframe}</span>
              <span className={`text-xs font-medium ${st.cls}`}>· {st.label}</span>
              {isPinnedScalpPos && (
                <span className="text-[11px] font-semibold text-sky-300">
                  · {isAr ? 'سكالبينغ آلي' : 'Auto-Scalp'}
                </span>
              )}
              {isReal && (
                <span className="text-[11px] font-bold text-[#F0B90B]">
                  · LIVE SPOT
                </span>
              )}
              {isStopSecured && (
                <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-400">
                  · <Lock className="w-3 h-3" /> {isAr ? 'تعادل مؤمّن' : 'BE Locked'}
                </span>
              )}
            </div>
            <div className="text-[11px] text-slate-400 truncate font-mono tabular-nums">
              {pos.stageAtEntry}
              {pos.binanceOrderId ? ` · #${pos.binanceOrderId}` : ''}
              {' · '}
              {formatDateTime(pos.openedAt, lang)}
            </div>
          </div>

          <div className="text-end font-mono tabular-nums shrink-0">
            <div
              className={`text-2xl font-bold leading-none ${
                profitable ? 'text-emerald-400' : 'text-rose-400'
              }`}
            >
              {pos.netPnlPct >= 0 ? '+' : ''}
              {pos.netPnlPct.toFixed(2)}%
            </div>
            <div className={`mt-1 text-xs font-semibold ${profitable ? 'text-emerald-300' : 'text-rose-300'}`}>
              {pos.netPnlUsd >= 0 ? '+' : '−'}${Math.abs(pos.netPnlUsd).toFixed(2)}
            </div>
          </div>
        </div>

        <div className="grid grid-cols-5 gap-2 text-xs font-mono tabular-nums border-y border-[#142033] py-3">
          <div>
            <div className="text-[10px] text-slate-500">{isAr ? 'الدخول' : 'Entry'}</div>
            <div className="text-white font-semibold mt-0.5">${formatPrice(pos.entryPrice)}</div>
          </div>
          <div>
            <div className="text-[10px] text-slate-500">{isAr ? 'السعر الحي' : 'Spot'}</div>
            <div className="text-sky-300 font-semibold mt-0.5">${formatPrice(pos.currentPrice)}</div>
          </div>
          <div>
            <div className="text-[10px] text-slate-500">{isAr ? 'الكمية' : 'Qty'}</div>
            <div className="text-slate-200 font-semibold mt-0.5">
              {pos.remainingQty >= 1 ? pos.remainingQty.toFixed(2) : pos.remainingQty.toFixed(4)}
            </div>
          </div>
          <div>
            <div className="text-[10px] text-slate-500">{isAr ? 'المبلغ' : 'Size'}</div>
            <div className="text-white font-semibold mt-0.5">${pos.initialNotionalUsd.toFixed(0)}</div>
          </div>
          <div>
            <div className="text-[10px] text-slate-500">{isAr ? 'الرسوم' : 'Fees'}</div>
            <div className="text-amber-300 font-semibold mt-0.5">${pos.feesPaidUsd.toFixed(2)}</div>
          </div>
        </div>

        <div className="space-y-2">
          <div className="relative h-2 rounded-full bg-[#131F31] overflow-hidden">
            <div
              className="absolute inset-y-0 start-0 rounded-full transition-all"
              style={{
                width: `${progressPct}%`,
                background: profitable
                  ? 'linear-gradient(90deg, #059669, #10B981)'
                  : 'linear-gradient(90deg, #DC2626, #F59E0B)',
              }}
            />
            <div
              className="absolute top-0 bottom-0 w-0.5 bg-white/80"
              style={{ left: `${entryMarkPct}%` }}
            />
          </div>
          <div className="flex items-center justify-between text-[11px] font-mono tabular-nums">
            <span className={!hasStop ? 'text-sky-300 font-sans' : isStopSecured ? 'text-emerald-300' : 'text-rose-300'}>
              {!hasStop
                ? isAr
                  ? 'بدون وقف (Spot)'
                  : 'No SL (Spot)'
                : `${isStopSecured ? (isAr ? 'وقف مؤمّن' : 'Trail SL') : 'SL'} $${formatPrice(pos.currentStopLoss)}`}
            </span>
            <span className="text-slate-500">
              TP2 ${formatPrice(pos.tp2)} · TP3 ${formatPrice(pos.tp3)}
            </span>
            <span className="text-emerald-300 font-semibold">
              TP1 ${formatPrice(pos.tp1)}
            </span>
          </div>
        </div>

        <div className="flex items-center justify-end gap-2 pt-1">
          <button
            type="button"
            onClick={() => onOpenChart(pos.symbol, pos.timeframe)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#24344D] text-xs font-medium text-sky-300 hover:border-sky-400/50 transition-colors whitespace-nowrap"
          >
            <LineChart className="w-3.5 h-3.5" />
            <span>{isAr ? 'الشارت' : 'Chart'}</span>
          </button>
          {armedCloseId === pos.id && (
            <button
              type="button"
              onClick={() => setArmedCloseId(null)}
              className="px-3 py-1.5 rounded-lg border border-slate-700 text-xs text-slate-300 hover:text-white transition-colors whitespace-nowrap"
            >
              {isAr ? 'تراجع' : 'Cancel'}
            </button>
          )}
          <button
            type="button"
            disabled={busyId === pos.id}
            onClick={() => void handleClose(pos.id, isReal)}
            className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold disabled:opacity-50 transition-colors whitespace-nowrap ${
              armedCloseId === pos.id
                ? 'bg-rose-600 hover:bg-rose-500 text-white'
                : 'border border-rose-500/35 bg-rose-500/10 hover:bg-rose-500/20 text-rose-300'
            }`}
          >
            {busyId === pos.id
              ? isAr
                ? 'جارٍ التنفيذ...'
                : 'Closing...'
              : armedCloseId === pos.id
                ? isAr
                  ? 'تأكيد البيع الفوري الآن'
                  : 'Confirm Real Sell Now'
                : isReal
                  ? isAr
                    ? 'بيع ماركت فوري'
                    : 'Market Sell'
                  : isAr
                    ? 'إغلاق الصفقة'
                    : 'Close Trade'}
          </button>
        </div>
      </article>
    );
  };

  return (
    <div dir={isAr ? 'rtl' : 'ltr'} className="space-y-6">
      <ApiKeyManager
        isOpen={showApiKeyModal}
        onClose={() => setShowApiKeyModal(false)}
        lang={lang}
        binanceSpotStatus={binanceSpotStatus}
        onRefreshBinanceStatus={onRefreshBinanceStatus}
      />

      {/* 1. Executive Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="space-y-1 min-w-0">
          <div className="flex items-center gap-2.5">
            <Wallet className={`w-5 h-5 shrink-0 ${isLiveMode ? 'text-[#F0B90B]' : 'text-emerald-400'}`} />
            <h2 className="text-lg sm:text-xl font-bold text-white tracking-tight [text-wrap:balance]">
              {isLiveMode
                ? isAr
                  ? 'منصة التداول الفوري الحقيقي · Binance Spot'
                  : 'Live Automated Spot Console · Binance Market'
                : isAr
                  ? 'منصة التداول الفوري والسكالبينغ الآلي (Spot Only)'
                  : 'Spot Auto-Trading & Continuous Scalping Console'}
            </h2>
          </div>
          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-400">
            <span className={isLiveMode ? 'text-[#F0B90B] font-semibold' : 'text-emerald-400 font-medium'}>
              {isLiveMode
                ? isAr
                  ? 'أوامر سوق حقيقية فورية'
                  : 'Real Binance Spot Market Orders'
                : isAr
                  ? 'محاكاة فورية دقيقة مع الرسوم والانزلاق'
                  : 'Virtual Spot Simulator (Fees & Slippage Included)'}
            </span>
            <span aria-hidden="true">·</span>
            <span className="font-mono tabular-nums">
              {isAr
                ? `حجم الأمر $${effectiveOrderUsd.toFixed(0)} · ${stopLossEnabled ? `وقف الخسارة −${(portfolio.config.stopLossPct ?? 1.5).toFixed(1)}%` : 'بدون وقف خسارة (Spot)'}`
                : `Order $${effectiveOrderUsd.toFixed(0)} · ${stopLossEnabled ? `SL −${(portfolio.config.stopLossPct ?? 1.5).toFixed(1)}%` : 'No SL (Spot Hold)'}`}
            </span>
            <span aria-hidden="true">·</span>
            <span className="font-mono tabular-nums">
              {isAr
                ? `حد الصفقات ${portfolio.config.maxOpenPositions}`
                : `Max ${portfolio.config.maxOpenPositions} open`}
            </span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          {onTriggerScan && (
            <button
              type="button"
              onClick={handleScanNow}
              disabled={scanningNow}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg border border-[#24344D] bg-[#0B1220] hover:border-sky-400/50 text-xs font-semibold text-slate-200 transition-colors whitespace-nowrap shrink-0 disabled:opacity-60"
            >
              <RefreshCw className={`w-3.5 h-3.5 text-sky-400 ${scanningNow ? 'animate-spin' : ''}`} />
              <span>
                {scanningNow
                  ? isAr
                    ? 'جارٍ الفحص...'
                    : 'Scanning...'
                  : isAr
                    ? 'فحص السوق'
                    : 'Scan Now'}
              </span>
            </button>
          )}

          <button
            type="button"
            onClick={() => {
              const next = !showSettingsDrawer;
              setShowSettingsDrawer(next);
              if (next && onRefreshBinanceStatus) {
                void onRefreshBinanceStatus(false);
              }
            }}
            className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-lg border text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
              showSettingsDrawer
                ? 'border-[#F0B90B]/60 bg-[#F0B90B]/10 text-[#F0B90B]'
                : 'border-[#24344D] bg-[#0B1220] hover:border-slate-500 text-slate-200'
            }`}
          >
            <SlidersHorizontal className="w-3.5 h-3.5" />
            <span>{isAr ? 'إعدادات المخاطر ورأس المال' : 'Risk & Capital Settings'}</span>
          </button>
        </div>
      </div>

      {/* 2. Shared Execution Environment, Binance Balance & Safety Guards */}
      <section className="rounded-xl border border-[#1E293B] bg-[#0B1220] p-4 sm:p-5">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-center">
          {/* Execution Mode */}
          <div className="lg:col-span-4 space-y-2">
            <div className="text-[11px] font-medium text-slate-400">
              {isAr ? 'بيئة التنفيذ المشتركة' : 'Execution Environment'}
            </div>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => void applyConfigUpdate({ executionMode: 'paper' })}
                className={`px-3 py-2 rounded-lg text-xs font-semibold border transition-colors text-center whitespace-nowrap ${
                  !isLiveMode
                    ? 'border-emerald-500/60 bg-emerald-500/12 text-emerald-300'
                    : 'border-[#162235] bg-[#070D17] text-slate-400 hover:text-slate-200'
                }`}
              >
                {isAr ? 'محاكاة (Paper)' : 'Paper Simulator'}
              </button>
              <button
                type="button"
                onClick={() => {
                  if (!binanceSpotStatus?.configured) {
                    setShowApiKeyModal(true);
                    return;
                  }
                  void applyConfigUpdate({ executionMode: 'live_binance' });
                }}
                className={`px-3 py-2 rounded-lg text-xs font-semibold border transition-colors text-center whitespace-nowrap ${
                  isLiveMode
                    ? 'border-[#F0B90B]/70 bg-[#F0B90B]/12 text-[#F0B90B]'
                    : 'border-[#162235] bg-[#070D17] text-slate-400 hover:text-slate-200'
                }`}
              >
                {isAr ? 'حقيقي Binance Spot' : 'Live Binance Spot'}
              </button>
            </div>
          </div>

          {/* Binance API & Free Balance */}
          <div className="lg:col-span-4 rounded-xl border border-[#162235] bg-[#070D17] px-4 py-3 flex items-center justify-between gap-3">
            <div className="min-w-0 space-y-0.5">
              <div className="flex items-center gap-2 text-[11px]">
                <span className="text-slate-400">Binance API:</span>
                {binanceSpotStatus?.configured ? (
                  <span
                    className={`font-semibold truncate ${
                      binanceSpotStatus.canTrade && !binanceSpotStatus.error
                        ? 'text-emerald-400'
                        : 'text-amber-300'
                    }`}
                  >
                    {binanceSpotStatus.canTrade && !binanceSpotStatus.error
                      ? `${binanceSpotStatus.testnet ? 'Testnet' : 'Mainnet'} · ${binanceSpotStatus.maskedKey}`
                      : binanceSpotStatus.error || (isAr ? 'فحص الصلاحية' : 'Check Key')}
                  </span>
                ) : (
                  <span className="text-amber-300 font-medium">
                    {isAr ? 'غير مربوط' : 'Not Connected'}
                  </span>
                )}
              </div>
              <div className="flex items-baseline gap-2">
                <span className="text-[11px] text-slate-500">
                  {isAr ? 'رصيد USDT الحر:' : 'Spot Free USDT:'}
                </span>
                <span className="font-mono text-sm font-bold tabular-nums text-white">
                  {binanceSpotStatus?.usdtFreeBalance !== null &&
                  binanceSpotStatus?.usdtFreeBalance !== undefined
                    ? `$${binanceSpotStatus.usdtFreeBalance.toFixed(2)}`
                    : '—'}
                </span>
              </div>
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={() => setShowApiKeyModal(true)}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-emerald-500/35 bg-[#101C2F] text-[11px] font-semibold text-emerald-300 hover:bg-[#162740] whitespace-nowrap"
                title={isAr ? 'إدارة مفاتيح Binance' : 'Manage Binance Keys'}
              >
                <KeyRound className="w-3 h-3" />
                <span>{isAr ? 'المفاتيح' : 'Keys'}</span>
              </button>
              {onRefreshBinanceStatus && (
                <button
                  type="button"
                  onClick={() => void handleRefreshBinance()}
                  disabled={refreshingBinance}
                  className="p-1.5 rounded-lg border border-[#24344D] bg-[#0B1220] text-slate-300 hover:border-sky-400/50 disabled:opacity-50"
                  title={isAr ? 'تحديث رصيد Binance' : 'Refresh Balance'}
                  aria-label={isAr ? 'تحديث رصيد Binance' : 'Refresh Balance'}
                >
                  <RefreshCw className={`w-3.5 h-3.5 text-sky-400 ${refreshingBinance ? 'animate-spin' : ''}`} />
                </button>
              )}
            </div>
          </div>

          {/* BTC Guard & Daily Loss Stop */}
          <div className="lg:col-span-4 grid grid-cols-2 gap-2.5">
            <div className="rounded-xl border border-[#162235] bg-[#070D17] px-3.5 py-2.5 space-y-1">
              <div className="flex items-center justify-between text-[11px] text-slate-400">
                <span>{isAr ? 'درع البيتكوين' : 'BTC Guard'}</span>
                <Shield
                  className={`w-3.5 h-3.5 ${
                    !respectBtcGuard
                      ? 'text-slate-500'
                      : effectiveBtcRegime?.regime === 'risk_off'
                        ? 'text-rose-400'
                        : effectiveBtcRegime?.regime === 'caution'
                          ? 'text-amber-300'
                          : 'text-emerald-400'
                  }`}
                />
              </div>
              <div
                className={`text-xs font-bold truncate ${
                  !respectBtcGuard
                    ? 'text-slate-400'
                    : effectiveBtcRegime?.regime === 'risk_off'
                      ? 'text-rose-400'
                      : effectiveBtcRegime?.regime === 'caution'
                        ? 'text-amber-300'
                        : 'text-emerald-400'
                }`}
              >
                {!respectBtcGuard
                  ? isAr
                    ? 'معطّل'
                    : 'Disabled'
                  : effectiveBtcRegime
                    ? isAr
                      ? effectiveBtcRegime.labelAr
                      : effectiveBtcRegime.labelEn
                    : isAr
                      ? 'آمن (Risk-On)'
                      : 'Risk-On'}
              </div>
              <div className="font-mono text-[10px] tabular-nums text-slate-500">
                {effectiveBtcRegime
                  ? `BTC 1h ${effectiveBtcRegime.change1hPct >= 0 ? '+' : ''}${effectiveBtcRegime.change1hPct.toFixed(2)}%`
                  : isAr
                    ? 'حماية مفعلة'
                    : 'Active Filter'}
              </div>
            </div>

            <div className="rounded-xl border border-[#162235] bg-[#070D17] px-3.5 py-2.5 space-y-1">
              <div className="flex items-center justify-between text-[11px] text-slate-400">
                <span>{isAr ? 'حد الخسارة اليومي' : 'Daily Loss Stop'}</span>
                <span className="font-mono tabular-nums text-slate-300">
                  ${effectiveOrderUsd.toFixed(0)}/ord
                </span>
              </div>
              <div
                className={`font-mono text-xs font-bold tabular-nums ${
                  isDailyLossHit ? 'text-rose-400' : 'text-white'
                }`}
              >
                ${dailyLossUsd.toFixed(2)} / ${dailyLossLimitUsd.toFixed(0)}
              </div>
              <div className="h-1.5 w-full bg-[#131F31] rounded overflow-hidden">
                <div
                  className={`h-full transition-all ${
                    isDailyLossHit
                      ? 'bg-rose-500'
                      : dailyLossPct >= 60
                        ? 'bg-amber-400'
                        : 'bg-emerald-400'
                  }`}
                  style={{ width: `${dailyLossPct}%` }}
                />
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Isolated Dual-Workspace Switcher */}
      <nav
        aria-label={isAr ? 'تبديل مساحة التداول' : 'Trading workspace selector'}
        role="tablist"
        className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-1.5 rounded-xl border border-[#1E293B] bg-[#0B1220]"
      >
        <button
          type="button"
          role="tab"
          aria-selected={workspaceTab === 'general'}
          onClick={() => setWorkspaceTab('general')}
          className={`rounded-lg px-4 py-3 text-start border transition-colors flex items-center justify-between gap-3 ${
            workspaceTab === 'general'
              ? 'border-emerald-500/45 bg-[#070D17] text-white'
              : 'border-transparent bg-transparent text-slate-400 hover:text-slate-200 hover:bg-[#070D17]/50'
          }`}
        >
          <div className="flex items-start gap-3 min-w-0">
            <Radar
              className={`w-4 h-4 shrink-0 mt-0.5 ${
                workspaceTab === 'general' ? 'text-emerald-400' : 'text-slate-500'
              }`}
            />
            <div className="min-w-0">
              <div className="text-sm font-bold truncate">
                {isAr ? 'التداول الآلي العام (متعدد العملات)' : 'General Auto-Trading (Market-Wide)'}
              </div>
              <div className="text-[11px] text-slate-400 mt-0.5 truncate">
                {isAr
                  ? 'مسح السوق الكامل · الأركان الستة · اختيار أقوى فرصة متكاملة'
                  : 'Full market scan · 6 confluence pillars · single strongest Spot setup'}
              </div>
            </div>
          </div>
          <div className="text-end font-mono text-[11px] tabular-nums shrink-0">
            <div className={generalAutoActive ? 'text-emerald-400 font-bold' : 'text-slate-500'}>
              {generalAutoActive
                ? isAr
                  ? 'يعمل الآن'
                  : 'Active'
                : isAr
                  ? 'متوقف'
                  : 'Standby'}
            </div>
            <div className="text-slate-400 mt-0.5">
              {openGeneralPositions.length} {isAr ? 'نشطة' : 'open'}
            </div>
          </div>
        </button>

        <button
          type="button"
          role="tab"
          aria-selected={workspaceTab === 'scalping'}
          onClick={() => setWorkspaceTab('scalping')}
          className={`rounded-lg px-4 py-3 text-start border transition-colors flex items-center justify-between gap-3 ${
            workspaceTab === 'scalping'
              ? 'border-[#F0B90B]/50 bg-[#070D17] text-white'
              : 'border-transparent bg-transparent text-slate-400 hover:text-slate-200 hover:bg-[#070D17]/50'
          }`}
        >
          <div className="flex items-start gap-3 min-w-0">
            <Crosshair
              className={`w-4 h-4 shrink-0 mt-0.5 ${
                workspaceTab === 'scalping' ? 'text-[#F0B90B]' : 'text-slate-500'
              }`}
            />
              <div className="min-w-0">
              <div className="text-sm font-bold truncate">
                {isAr ? 'السكالبينغ الآلي الذكي (اختيار وقنص آلي)' : 'Smart Auto-Scalping (AI Selection & Snipe)'}
              </div>
              <div className="text-[11px] text-slate-400 mt-0.5 truncate font-mono tabular-nums">
                {portfolio.config.pinnedScalpAutoRotate !== false
                  ? isAr
                    ? `${portfolio.config.pinnedScalpSymbol || smartScalpCandidates[0]?.symbol || 'اختيار ذكي آلي'} · الفرص الذكية · +${(portfolio.config.pinnedScalpProfitPct ?? 1.2).toFixed(2)}%`
                    : `${portfolio.config.pinnedScalpSymbol || smartScalpCandidates[0]?.symbol || 'Smart Auto-Select'} · Intel + Strat · +${(portfolio.config.pinnedScalpProfitPct ?? 1.2).toFixed(2)}%`
                  : isAr
                    ? `${portfolio.config.pinnedScalpSymbol || normalizedPinnedDraft || '—'} · تثبيت يدوي · +${(portfolio.config.pinnedScalpProfitPct ?? 1.2).toFixed(2)}%`
                    : `${portfolio.config.pinnedScalpSymbol || normalizedPinnedDraft || '—'} · Manual · +${(portfolio.config.pinnedScalpProfitPct ?? 1.2).toFixed(2)}%`}
              </div>
            </div>
          </div>
          <div className="text-end font-mono text-[11px] tabular-nums shrink-0">
            <div className={scalpAutoActive ? 'text-[#F0B90B] font-bold' : 'text-slate-500'}>
              {scalpAutoActive
                ? isAr
                  ? 'يعمل الآن'
                  : 'Active'
                : isAr
                  ? 'متوقف'
                  : 'Standby'}
            </div>
            <div className="text-slate-400 mt-0.5">
              {openScalpPositions.length} {isAr ? 'نشطة' : 'open'}
            </div>
          </div>
        </button>
      </nav>

      {actionMsg && (
        <div
          role="status"
          className={`rounded-xl border px-4 py-3 text-xs flex items-center gap-2 ${
            actionMsg.ok
              ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300'
              : 'border-rose-500/30 bg-rose-500/10 text-rose-300'
          }`}
        >
          {actionMsg.ok ? (
            <CheckCircle2 className="w-4 h-4 shrink-0" />
          ) : (
            <XCircle className="w-4 h-4 shrink-0" />
          )}
          <span>{actionMsg.text}</span>
        </div>
      )}

      {/* Workspace B: Dedicated Continuous Auto-Scalping */}
      {workspaceTab === 'scalping' && (() => {
        const feePct = Number.isFinite(portfolio.config.feePct)
          ? Math.max(0, Number(portfolio.config.feePct))
          : 0.1;
        const roundTripFeePct = Number((feePct * 2 + 0.05).toFixed(2));
        const safeMarginDraft = Number.isFinite(pinnedProfitDraft)
          ? Math.max(0.25, Math.min(20, pinnedProfitDraft))
          : 1.2;
        const estNetMarginPct = Number((safeMarginDraft - feePct * 2).toFixed(2));
        const estNetUsd = Number(((effectiveOrderUsd * estNetMarginPct) / 100).toFixed(2));
        const estTargetPrice = pinnedCoinLiveInfo?.price
          ? pinnedCoinLiveInfo.price * (1 + safeMarginDraft / 100)
          : null;
        const feeWarning = safeMarginDraft <= roundTripFeePct;
        const pinnedHasPendingChanges =
          pinnedScalpActive &&
          (normalizedPinnedDraft !== (portfolio.config.pinnedScalpSymbol || '') ||
            Math.abs(safeMarginDraft - (portfolio.config.pinnedScalpProfitPct ?? 1.2)) >= 0.01);

        const smartAutoSelectOn = portfolio.config.pinnedScalpAutoRotate !== false;
        const activeScalpSymbol =
          portfolio.config.pinnedScalpSymbol ||
          (smartAutoSelectOn
            ? smartScalpCandidates[0]?.symbol || suggestedScalpCoins[0]?.symbol || ''
            : normalizedPinnedDraft);
        const activeScalpMargin = portfolio.config.pinnedScalpProfitPct ?? safeMarginDraft;
        const quickMargins = [0.6, 0.8, 1.0, 1.2, 1.5, 2.0, 3.0];

        const handleStartOrUpdatePinnedScalp = async () => {
          if (!balanceGateStatus.ok) {
            if (isLiveMode && (!binanceSpotStatus?.configured || !binanceSpotStatus?.canTrade)) {
              setShowApiKeyModal(true);
            }
            setActionMsg({
              ok: false,
              text: isAr ? balanceGateStatus.reasonAr : balanceGateStatus.reasonEn,
            });
            return;
          }

          let sym = '';
          if (smartAutoSelectOn) {
            const smartPick = smartScalpCandidates[0]?.symbol || suggestedScalpCoins[0]?.symbol || '';
            sym = smartPick ? normalizeUsdtSymbol(smartPick) : '';
          } else {
            sym = normalizeUsdtSymbol(pinnedSymbolDraft);
            if (!sym) {
              setActionMsg({
                ok: false,
                text: isAr
                  ? 'أدخل رمز عملة USDT صحيح أو فعّل الاختيار الذكي التلقائي'
                  : 'Enter a valid USDT pair or enable Smart Auto Coin Selection',
              });
              return;
            }
          }
          if (sym) {
            setPinnedSymbolDraft(sym);
          }
          const updatedOk = await applyConfigUpdate({
            pinnedScalpSymbol: sym,
            pinnedScalpProfitPct: Number(safeMarginDraft.toFixed(2)),
            pinnedScalpEnabled: true,
            autoTradingEnabled: true,
          });
          if (updatedOk) {
            setActionMsg({
              ok: true,
              text: sym
                ? isAr
                  ? `تم تفعيل السكالبينغ الذكي — العملة المختارة آلياً ${sym} (تحليل + انتظار قنص نقطة الدخول المحسوبة)`
                  : `Smart Auto-Scalp started on ${sym} — analyzing & waiting to snipe optimal entry price`
                : isAr
                  ? 'تم تفعيل السكالبينغ الذكي — سيختار المحرك أقوى عملة من الاستراتيجيات ومركز الفرص الذكية ويقتنص نقطة دخولها'
                  : 'Smart Auto-Scalp activated — engine will auto-select top Opportunity Intelligence coin & snipe entry',
            });
          }
        };

        const handleStopPinnedScalp = async () => {
          await applyConfigUpdate({ pinnedScalpEnabled: false });
          setActionMsg({
            ok: true,
            text: isAr
              ? 'تم إيقاف السكالبينغ الآلي المستمر'
              : 'Continuous auto-scalping stopped',
          });
        };

        const autocompleteSymbols = Array.from(
          new Set([
            ...smartScalpCandidates.map((c) => c.symbol),
            ...suggestedScalpCoins.map((c) => c.symbol),
            ...scanResults.slice(0, 50).map((r) => r.symbol),
          ])
        );

        return (
          <div className="space-y-6">
            {/* B1. Auto-Scalping Command Strip */}
            <section className="rounded-xl border border-[#1E293B] bg-[#0B1220] p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[#182436] pb-4">
                <div className="flex items-start gap-3 min-w-0">
                  <Crosshair
                    className={`w-5 h-5 shrink-0 mt-0.5 ${
                      scalpAutoActive ? 'text-[#F0B90B]' : 'text-sky-400'
                    }`}
                  />
                  <div className="min-w-0">
                    <h3 className="text-base font-bold text-white tracking-tight">
                      {isAr
                        ? 'وحدة السكالبينغ الآلي الذكي (اختيار العملة + تحليل وقنص الدخول)'
                        : 'Smart Continuous Auto-Scalping (Auto-Select & Sniper Entry)'}
                    </h3>
                    <div className="flex flex-wrap items-center gap-2 text-xs text-slate-400 mt-0.5">
                      <span className={scalpAutoActive ? 'text-[#F0B90B] font-semibold' : 'text-slate-300'}>
                        {scalpAutoActive
                          ? isAr
                            ? `يعمل آلياً · ${activeScalpSymbol || 'قيد اختيار العملة من مركز الفرص الذكية'}`
                            : `Active · ${activeScalpSymbol || 'Selecting via Opportunity Intelligence'}`
                          : isAr
                            ? 'يختار العملة آلياً بالاستراتيجيات ومركز الفرص الذكية ويقتنص الدخول'
                            : 'Selects top coin via Strategies + Opportunity Intelligence & snipes entry'}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>
                        {smartAutoSelectOn
                          ? isAr
                            ? 'تبديل واختيار ذكي آلي ← الاستراتيجيات + الفرص الذكية'
                            : 'Smart Auto-Select ← Strategies + Opportunity Intelligence'
                          : isAr
                            ? 'عملة محددة يدوياً'
                            : 'Manual Coin Lock'}
                      </span>
                    </div>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2.5 shrink-0">
                  {pinnedScalpActive && pinnedHasPendingChanges && (
                    <button
                      type="button"
                      onClick={() => void handleStartOrUpdatePinnedScalp()}
                      className="px-4 py-2 rounded-lg border border-emerald-400/60 bg-emerald-500/15 text-emerald-200 hover:bg-emerald-500/25 text-xs font-bold whitespace-nowrap transition-colors"
                    >
                      {isAr ? 'تحديث العملة والهامش' : 'Apply Changes'}
                    </button>
                  )}

                  {scalpAutoActive ? (
                    <button
                      type="button"
                      onClick={() => void handleStopPinnedScalp()}
                      className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-rose-500/15 border border-rose-400/50 text-rose-200 hover:bg-rose-500/25 text-xs font-bold whitespace-nowrap transition-colors"
                    >
                      <Square className="w-3.5 h-3.5 fill-current" />
                      <span>{isAr ? 'إيقاف السكالبينغ الآلي' : 'Stop Auto-Scalp'}</span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => void handleStartOrUpdatePinnedScalp()}
                      disabled={!balanceGateStatus.ok}
                      title={!balanceGateStatus.ok ? (isAr ? balanceGateStatus.reasonAr : balanceGateStatus.reasonEn) : undefined}
                      className={`inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-bold whitespace-nowrap transition-colors ${
                        !balanceGateStatus.ok
                          ? 'bg-slate-800 border border-rose-500/40 text-slate-400 cursor-not-allowed'
                          : isLiveMode
                            ? 'bg-[#F0B90B] hover:bg-[#dca709] text-[#140E02]'
                            : 'bg-[#10B981] hover:bg-[#0ea271] text-[#04140E]'
                      }`}
                    >
                      <Play className="w-3.5 h-3.5 fill-current" />
                      <span>
                        {!balanceGateStatus.ok
                          ? isAr
                            ? 'يتطلب توفر الرصيد للبدء'
                            : 'Balance Required to Start'
                          : isLiveMode
                            ? isAr
                              ? 'تشغيل السكالبينغ الحقيقي'
                              : 'Start Live Auto-Scalp'
                            : isAr
                              ? 'تشغيل السكالبينغ الآلي'
                              : 'Start Auto-Scalp'}
                      </span>
                    </button>
                  )}
                </div>
              </div>

              {!balanceGateStatus.ok && (
                <div className="rounded-lg border border-rose-500/35 bg-rose-500/10 px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs text-rose-200">
                  <div className="flex items-center gap-2">
                    <ShieldAlert className="w-4 h-4 text-rose-400 shrink-0" />
                    <span>{isAr ? balanceGateStatus.reasonAr : balanceGateStatus.reasonEn}</span>
                  </div>
                  <span className="font-mono text-[11px] tabular-nums text-rose-300">
                    {isAr
                      ? `المتاح: ${balanceGateStatus.availableBalanceUsd !== null ? `$${balanceGateStatus.availableBalanceUsd.toFixed(2)}` : '—'} · المطلوب: $${balanceGateStatus.requiredOrderUsd.toFixed(0)}`
                      : `Avail: ${balanceGateStatus.availableBalanceUsd !== null ? `$${balanceGateStatus.availableBalanceUsd.toFixed(2)}` : '—'} · Req: $${balanceGateStatus.requiredOrderUsd.toFixed(0)}`}
                  </span>
                </div>
              )}

              <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 font-mono tabular-nums">
                <div className="rounded-lg border border-[#162235] bg-[#070D17] px-3.5 py-2.5">
                  <div className="text-[11px] font-sans text-slate-400">
                    {smartAutoSelectOn
                      ? isAr
                        ? 'العملة المختارة ذكياً'
                        : 'Smart Picked Coin'
                      : isAr
                        ? 'العملة المستهدفة'
                        : 'Target Coin'}
                  </div>
                  <div className="mt-1 text-base font-bold text-white">
                    {activeScalpSymbol || (isAr ? 'اختيار آلي...' : 'Auto Pick...')}
                  </div>
                </div>

                <div className="rounded-lg border border-[#162235] bg-[#070D17] px-3.5 py-2.5">
                  <div className="text-[11px] font-sans text-slate-400">
                    {isAr ? 'هامش الربح المستهدف' : 'Target Margin'}
                  </div>
                  <div className="mt-1 text-base font-bold text-emerald-400">
                    +{activeScalpMargin.toFixed(2)}%
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => void applyConfigUpdate({ stopLossEnabled: !stopLossEnabled })}
                  className="rounded-lg border border-[#162235] hover:border-[#293D5C] bg-[#070D17] px-3.5 py-2.5 text-start transition-colors"
                >
                  <div className="flex items-center justify-between text-[11px] font-sans text-slate-400">
                    <span>{isAr ? 'الأمر / وقف الخسارة' : 'Size / Stop Loss'}</span>
                    <span className={stopLossEnabled ? 'text-rose-300 font-semibold' : 'text-sky-300 font-semibold'}>
                      {stopLossEnabled ? (isAr ? 'تبديل' : 'ON') : isAr ? 'تفعيل SL' : 'OFF'}
                    </span>
                  </div>
                  <div className="mt-1 text-sm font-bold text-slate-200">
                    ${effectiveOrderUsd.toFixed(0)} ·{' '}
                    {stopLossEnabled
                      ? `SL −${(portfolio.config.stopLossPct ?? 1.5).toFixed(1)}%`
                      : isAr
                        ? 'بدون وقف (Spot)'
                        : 'No SL'}
                  </div>
                </button>

                <div className="rounded-lg border border-[#162235] bg-[#070D17] px-3.5 py-2.5">
                  <div className="text-[11px] font-sans text-slate-400">
                    {isAr ? 'خوارزمية اختيار العملة' : 'Coin Selection Engine'}
                  </div>
                  <div
                    className={`mt-1 text-xs font-sans font-bold ${
                      smartAutoSelectOn ? 'text-[#F0B90B]' : 'text-slate-300'
                    }`}
                  >
                    {smartAutoSelectOn
                      ? isAr
                        ? 'آلي ذكي + الفرص الذكية'
                        : 'Auto: Strat + Intel'
                      : isAr
                        ? 'ثابت على العملة'
                        : 'Fixed Coin'}
                  </div>
                </div>
              </div>

              {renderConditionScannerStrip()}

              <div className="flex flex-wrap items-center justify-between gap-2 text-xs rounded-lg bg-[#070D17] border border-[#142033] px-3.5 py-2.5">
                <div className="flex items-center gap-2 min-w-0">
                  <Activity
                    className={`w-3.5 h-3.5 shrink-0 ${
                      scalpAutoActive ? 'text-[#F0B90B]' : 'text-slate-500'
                    }`}
                  />
                  <span className="text-slate-300 truncate">
                    {autoTradingStatus?.lastError
                      ? autoTradingStatus.lastError
                      : scalpAutoActive && autoTradingStatus?.lastSkipReason
                        ? autoTradingStatus.lastSkipReason
                        : isAr
                          ? conditionScannerStatus.reasonAr
                          : conditionScannerStatus.reasonEn}
                  </span>
                </div>
                <div className="flex flex-wrap items-center gap-3 font-mono text-[11px] tabular-nums shrink-0">
                  {autoTradingStatus?.waitingEntryTarget && (
                    <span className="text-sky-300 flex flex-wrap items-center gap-1.5">
                      <span>{autoTradingStatus.waitingEntryTarget.symbol}</span>
                      {typeof autoTradingStatus.waitingEntryTarget.pillarsPassed === 'number' && (
                        <span className="text-emerald-300 font-sans">
                          [{autoTradingStatus.waitingEntryTarget.pillarsPassed}/{autoTradingStatus.waitingEntryTarget.pillarsTotal ?? 6} {isAr ? 'أركان' : 'Pillars'}]
                        </span>
                      )}
                      <span className="text-slate-400">
                        ${formatPrice(autoTradingStatus.waitingEntryTarget.livePrice)} →
                      </span>
                      <span className="text-emerald-300 font-semibold">
                        ${formatPrice(autoTradingStatus.waitingEntryTarget.entryPrice)}
                      </span>
                      <span className="text-amber-300">
                        ({autoTradingStatus.waitingEntryTarget.distancePct >= 0 ? '+' : ''}
                        {autoTradingStatus.waitingEntryTarget.distancePct.toFixed(2)}%)
                      </span>
                    </span>
                  )}
                  <span className="text-slate-400">
                    {activeScalpSymbol
                      ? isAr
                        ? `دورات ${activeScalpSymbol}: ${pinnedCoinCycleStats.total} (${pinnedCoinCycleStats.wins} ربح)`
                        : `${activeScalpSymbol} cycles: ${pinnedCoinCycleStats.total} (${pinnedCoinCycleStats.wins} W)`
                      : isAr
                        ? 'بانتظار الاختيار الذكي'
                        : 'Awaiting Smart Pick'}
                  </span>
                </div>
              </div>
            </section>

            {/* B2. Side-by-Side: Scalping Controller + Suggested Scalping Coins */}
            <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-stretch">
              {/* Single-Coin Auto-Scalp Controller Card */}
              <section className="xl:col-span-6 rounded-xl border border-[#1E293B] bg-[#0B1220] p-6 flex flex-col justify-between gap-5">
                <div className="space-y-5">
                  <div className="flex items-start justify-between gap-3 border-b border-[#182436] pb-3.5">
                    <div>
                      <h4 className="text-base font-bold text-white">
                        {isAr ? 'ضبط الاختيار الذكي وهامش الربح' : 'Smart Coin Selection & Profit Margin'}
                      </h4>
                      <p className="text-xs text-slate-400 mt-0.5">
                        {smartAutoSelectOn
                          ? isAr
                            ? 'يختار العملة تلقائياً بخوارزميات الاستراتيجيات ومركز الفرص الذكية ويقتنص الدخول'
                            : 'Automatically selects coins via Strategies + Opportunity Intelligence and snipes entry'
                          : isAr
                            ? 'حدد العملة يدوياً وهامش الربح لكل دورة دون المساس ببقية إعدادات المخاطر'
                            : 'Manually lock pair and per-cycle profit margin without altering risk parameters'}
                      </p>
                    </div>
                    {pinnedCoinLiveInfo && (
                      <button
                        type="button"
                        onClick={() => onOpenChart(pinnedCoinLiveInfo.symbol, pinnedCoinLiveInfo.timeframe)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#24344D] bg-[#070D17] text-xs font-medium text-sky-300 hover:border-sky-400/50 whitespace-nowrap shrink-0"
                      >
                        <LineChart className="w-3.5 h-3.5" />
                        <span>{isAr ? 'الشارت' : 'Chart'}</span>
                      </button>
                    )}
                  </div>

                  {/* Coin Symbol + Profit Margin Inputs */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                    <label className="rounded-lg border border-[#162235] bg-[#070D17] px-4 py-3 block">
                      <div className="flex items-center justify-between text-[11px] text-slate-400">
                        <span>
                          {smartAutoSelectOn
                            ? isAr
                              ? 'المختارة آلياً الآن (أو اكتب للتثبيت)'
                              : 'Auto-Picked Pair (or type to pin)'
                            : isAr
                              ? 'العملة المستهدفة (USDT)'
                              : 'Target Coin (USDT)'}
                        </span>
                        {pinnedCoinLiveInfo && (
                          <span className="font-mono tabular-nums text-sky-300">
                            ${formatPrice(pinnedCoinLiveInfo.price)}
                          </span>
                        )}
                      </div>
                      <input
                        type="text"
                        list="pinned-scalp-symbols"
                        value={pinnedSymbolDraft}
                        onChange={(e) => {
                          pinnedDraftEditedRef.current = true;
                          setPinnedSymbolDraft(e.target.value.toUpperCase());
                        }}
                        placeholder={isAr ? 'تلقائي ذكي (Opportunity Intel)' : 'Auto Smart Pick'}
                        className="mt-2 w-full bg-transparent font-mono text-lg font-bold text-white outline-none uppercase tracking-wide"
                      />
                      <datalist id="pinned-scalp-symbols">
                        {autocompleteSymbols.map((sym) => (
                          <option key={sym} value={sym} />
                        ))}
                      </datalist>
                    </label>

                    <label className="rounded-lg border border-[#162235] bg-[#070D17] px-4 py-3 block">
                      <div className="flex items-center justify-between text-[11px] text-slate-400">
                        <span>{isAr ? 'هامش الربح المطلوب %' : 'Profit Margin %'}</span>
                        <span className="font-mono tabular-nums text-emerald-400">
                          {estNetMarginPct >= 0
                            ? `+${estNetMarginPct.toFixed(2)}%`
                            : `${estNetMarginPct.toFixed(2)}%`}{' '}
                          {isAr ? 'صافي' : 'Net'}
                        </span>
                      </div>
                      <div className="mt-2 flex items-baseline gap-1.5">
                        <input
                          type="number"
                          min={0.25}
                          max={20}
                          step={0.1}
                          value={pinnedProfitDraft}
                          onChange={(e) => setPinnedProfitDraft(Number(e.target.value))}
                          className="w-full bg-transparent font-mono text-lg font-bold text-emerald-400 outline-none tabular-nums"
                        />
                        <span className="font-mono text-xs text-slate-400">%</span>
                      </div>
                    </label>
                  </div>

                  {/* Quick Margin Presets */}
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs text-slate-400">
                      {isAr ? 'اختيار سريع للهامش:' : 'Quick Margin:'}
                    </span>
                    <div className="flex flex-wrap items-center gap-1.5">
                      {quickMargins.map((m) => (
                        <button
                          key={m}
                          type="button"
                          onClick={() => setPinnedProfitDraft(m)}
                          className={`px-3 py-1.5 rounded-lg font-mono text-xs font-semibold border transition-colors tabular-nums ${
                            Math.abs(safeMarginDraft - m) < 0.05
                              ? 'border-emerald-400/60 bg-emerald-500/15 text-emerald-300'
                              : 'border-[#162235] bg-[#070D17] text-slate-400 hover:text-slate-200'
                          }`}
                        >
                          +{m}%
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Smart Auto Coin Selection Toggle */}
                  <button
                    type="button"
                    onClick={() => {
                      const nextAuto = !(portfolio.config.pinnedScalpAutoRotate !== false);
                      if (nextAuto) {
                        pinnedDraftEditedRef.current = false;
                      }
                      void applyConfigUpdate({
                        pinnedScalpAutoRotate: nextAuto,
                      });
                    }}
                    className={`w-full rounded-lg border px-4 py-3 text-start flex items-center justify-between gap-3 transition-colors ${
                      portfolio.config.pinnedScalpAutoRotate !== false
                        ? 'border-emerald-500/45 bg-emerald-500/8'
                        : 'border-[#162235] bg-[#070D17]'
                    }`}
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <Repeat
                        className={`w-4 h-4 shrink-0 ${
                          portfolio.config.pinnedScalpAutoRotate !== false
                            ? 'text-emerald-400'
                            : 'text-slate-500'
                        }`}
                      />
                      <span className="text-xs font-medium text-slate-200">
                        {isAr
                          ? 'الاختيار والتدوير الذكي آلياً للعملات (الاستراتيجيات + مركز الفرص الذكية Opportunity Intelligence)'
                          : 'Smart Auto Coin Selection & Rotation (All Strategies + Opportunity Intelligence)'}
                      </span>
                    </div>
                    <span
                      className={`font-mono text-xs font-bold shrink-0 ${
                        portfolio.config.pinnedScalpAutoRotate !== false
                          ? 'text-emerald-400'
                          : 'text-slate-500'
                      }`}
                    >
                      {portfolio.config.pinnedScalpAutoRotate !== false
                        ? isAr
                          ? 'تلقائي ذكي'
                          : 'SMART AUTO'
                        : isAr
                          ? 'يدوي'
                          : 'MANUAL'}
                    </span>
                  </button>

                  {/* Cycle Projection Strip */}
                  <div className="grid grid-cols-3 gap-2 rounded-lg border border-[#162235] bg-[#070D17] px-4 py-3 font-mono text-xs tabular-nums">
                    <div>
                      <div className="text-[10px] font-sans text-slate-500">
                        {isAr ? 'سعر البيع المستهدف' : 'Est. Exit Price'}
                      </div>
                      <div className="text-white font-semibold mt-1">
                        {estTargetPrice ? `$${formatPrice(estTargetPrice)}` : '—'}
                      </div>
                    </div>
                    <div>
                      <div className="text-[10px] font-sans text-slate-500">
                        {isAr ? 'صافي الدورة التقديري' : 'Est. Net / Cycle'}
                      </div>
                      <div
                        className={`font-semibold mt-1 ${
                          estNetUsd >= 0 ? 'text-emerald-400' : 'text-rose-400'
                        }`}
                      >
                        {estNetUsd >= 0 ? '+' : '−'}${Math.abs(estNetUsd).toFixed(2)}
                      </div>
                    </div>
                    <div>
                      <div className="text-[10px] font-sans text-slate-500">
                        {isAr ? 'سيولة / زخم العملة' : 'RSI / Taker Buy'}
                      </div>
                      <div className="text-sky-300 font-semibold mt-1">
                        {pinnedCoinLiveInfo
                          ? `RSI ${pinnedCoinLiveInfo.rsi.toFixed(0)} · ${pinnedCoinLiveInfo.takerBuyPct.toFixed(0)}%`
                          : '—'}
                      </div>
                    </div>
                  </div>

                  {feeWarning && (
                    <div className="text-xs text-amber-300 rounded-lg border border-amber-500/30 bg-amber-500/10 px-3.5 py-2.5">
                      {isAr
                        ? `الهامش (${safeMarginDraft.toFixed(2)}%) قريب أو أقل من رسوم المنصة (${roundTripFeePct}%) — يُنصح بهامش ≥ ${(roundTripFeePct + 0.15).toFixed(2)}%.`
                        : `Margin (${safeMarginDraft.toFixed(2)}%) does not exceed exchange fees (${roundTripFeePct}%).`}
                    </div>
                  )}
                </div>

                <div className="pt-3 border-t border-[#182436] flex items-center justify-between gap-2 text-[11px] text-slate-400">
                  <span>
                    {isAr
                      ? 'يبقى حجم الأمر وبقية إعدادات المخاطر كما هي بدون تعديل.'
                      : 'All position size and risk guard parameters remain unchanged.'}
                  </span>
                </div>
              </section>

              {/* Smart Selected + Suggested Scalping Coins Panel */}
              <section className="xl:col-span-6 rounded-xl border border-[#1E293B] bg-[#0B1220] p-6 flex flex-col justify-between gap-4">
                <div className="space-y-4">
                  <div className="flex items-center justify-between gap-2 border-b border-[#182436] pb-3.5">
                    <div>
                      <h4 className="text-base font-bold text-white">
                        {isAr
                          ? 'المرشحات الذكية (الاستراتيجيات + مركز الفرص الذكية)'
                          : 'Smart Scalp Candidates (Strategies + Opportunity Intel)'}
                      </h4>
                      <p className="text-xs text-slate-400 mt-0.5">
                        {isAr
                          ? 'مرتبة بالخوارزميات الذكية عبر 8 استراتيجيات ومركز الفرص الذكية لاقتناص الدخول'
                          : 'Ranked algorithmically across script strategies & Opportunity Intelligence'}
                      </p>
                    </div>
                    <span className="font-mono text-xs tabular-nums text-slate-400 shrink-0">
                      {smartScalpCandidates.length > 0 ? smartScalpCandidates.length : suggestedScalpCoins.length}
                    </span>
                  </div>

                  {smartScalpCandidates.length === 0 && suggestedScalpCoins.length === 0 ? (
                    <div className="rounded-lg border border-dashed border-[#1E2D47] bg-[#070D17] p-8 text-center text-xs text-slate-400 space-y-3">
                      <div>
                        {isAr
                          ? 'اضغط "فحص السوق" لتوليد ترشيحات الخوارزمية الذكية ومركز الفرص الذكية.'
                          : 'Run a market scan to populate smart algorithmic scalping candidates.'}
                      </div>
                      {onTriggerScan && (
                        <button
                          type="button"
                          onClick={handleScanNow}
                          disabled={scanningNow}
                          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg border border-[#24344D] bg-[#0B1220] text-sky-300 text-xs font-semibold hover:border-sky-400/50"
                        >
                          <RefreshCw className={`w-3.5 h-3.5 ${scanningNow ? 'animate-spin' : ''}`} />
                          <span>{isAr ? 'فحص الآن' : 'Scan Now'}</span>
                        </button>
                      )}
                    </div>
                  ) : smartScalpCandidates.length > 0 ? (
                    <div className="divide-y divide-[#142033] rounded-lg border border-[#162235] bg-[#070D17] overflow-hidden">
                      {smartScalpCandidates.slice(0, 6).map((cand, idx) => {
                        const isSelected = normalizedPinnedDraft === cand.symbol;
                        const isCurrentlyPinned =
                          pinnedScalpActive && portfolio.config.pinnedScalpSymbol === cand.symbol;
                        const isLeader = idx === 0;
                        const scorePct = Math.max(0, Math.min(100, cand.smartScore));
                        return (
                          <div
                            key={cand.symbol}
                            className={`px-4 py-3 flex items-center justify-between gap-3 transition-colors ${
                              isCurrentlyPinned || isSelected ? 'bg-[#0F1B2E]' : 'hover:bg-[#0B1525]'
                            }`}
                          >
                            <div className="min-w-0 flex-1 space-y-1.5">
                              <div className="flex flex-wrap items-center gap-2 text-xs">
                                <span
                                  className={`font-mono font-bold tabular-nums ${
                                    isLeader ? 'text-[#F0B90B]' : 'text-slate-500'
                                  }`}
                                >
                                  #{idx + 1}
                                </span>
                                <span className="font-mono font-bold text-white">
                                  {cand.baseAsset}/USDT
                                </span>
                                <span className="font-mono text-[11px] text-sky-300">
                                  · {cand.timeframe}
                                </span>
                                <span className="font-mono text-[11px] font-bold text-emerald-400 tabular-nums">
                                  · {cand.smartScore}/100
                                </span>
                                <span className="text-[11px] font-mono text-amber-300 tabular-nums">
                                  · {cand.pillarsPassed}/{cand.pillarsTotal} {isAr ? 'أركان' : 'Pillars'}
                                </span>
                                {typeof cand.projectedMovePct === 'number' && cand.projectedMovePct > 0 && (
                                  <span className="text-[11px] font-mono text-emerald-300 tabular-nums">
                                    · {isAr ? `مدى +${cand.projectedMovePct.toFixed(1)}%` : `Room +${cand.projectedMovePct.toFixed(1)}%`}
                                  </span>
                                )}
                                {cand.selectionTier === 'tier1_confluence' ? (
                                  <span className="text-[11px] font-semibold text-sky-300">
                                    · {isAr ? 'نخبة الذكاء' : 'Intel #1'}
                                  </span>
                                ) : (
                                  <span className="text-[11px] font-semibold text-emerald-300">
                                    · {isAr ? 'قادر على الهدف' : 'Target-Fit'}
                                  </span>
                                )}
                                {isLeader && (
                                  <span className="text-[11px] font-semibold text-[#F0B90B]">
                                    · {isAr ? 'المتصدرة الذكية' : 'Smart #1'}
                                  </span>
                                )}
                                {isCurrentlyPinned && (
                                  <span className="text-[11px] font-semibold text-emerald-300">
                                    · {isAr ? 'قيد القنص' : 'Sniping'}
                                  </span>
                                )}
                              </div>

                              <div className="h-1 w-full max-w-[200px] bg-[#131F31] rounded-full overflow-hidden">
                                <div
                                  className={`h-full ${isLeader ? 'bg-[#F0B90B]' : 'bg-emerald-400'}`}
                                  style={{ width: `${scorePct}%` }}
                                />
                              </div>

                              <div className="text-[11px] text-slate-400 truncate font-mono tabular-nums">
                                ${formatPrice(cand.price)} → {isAr ? 'دخول' : 'Entry'} ${formatPrice(cand.entryPrice)} ·{' '}
                                <span className="text-slate-300 font-sans">
                                  {isAr ? cand.reasonAr : cand.reasonEn}
                                </span>
                              </div>
                            </div>

                            <div className="flex items-center gap-1.5 shrink-0">
                              <button
                                type="button"
                                onClick={() => setPinnedProfitDraft(cand.suggestedProfitPct)}
                                title={isAr ? 'اعتماد هامش الربح المقترح' : 'Adopt suggested margin'}
                                className="px-2.5 py-1.5 rounded-lg border border-[#1E2D47] bg-[#0B1220] hover:border-emerald-400/50 font-mono text-[11px] font-semibold text-emerald-300 tabular-nums whitespace-nowrap"
                              >
                                +{cand.suggestedProfitPct.toFixed(1)}%
                              </button>
                              <button
                                type="button"
                                onClick={() => onOpenChart(cand.symbol, cand.timeframe)}
                                className="p-1.5 rounded-lg border border-[#24344D] text-slate-300 hover:border-slate-500"
                                title={isAr ? 'عرض الشارت' : 'Chart'}
                                aria-label={isAr ? `شارت ${cand.symbol}` : `${cand.symbol} Chart`}
                              >
                                <LineChart className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  pinnedDraftEditedRef.current = true;
                                  setPinnedSymbolDraft(cand.symbol);
                                  void applyConfigUpdate({
                                    pinnedScalpAutoRotate: false,
                                    pinnedScalpSymbol: cand.symbol,
                                  });
                                }}
                                className={`px-3 py-1.5 rounded-lg text-[11px] font-bold whitespace-nowrap transition-colors ${
                                  isSelected && !smartAutoSelectOn
                                    ? 'bg-sky-500/20 border border-sky-400/60 text-sky-200'
                                    : 'bg-[#101C2F] border border-[#24344D] text-slate-200 hover:border-sky-400/50'
                                }`}
                              >
                                {isSelected && !smartAutoSelectOn
                                  ? isAr
                                    ? 'مثبتة'
                                    : 'Locked'
                                  : isAr
                                    ? 'تثبيت'
                                    : 'Pin'}
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  ) : (
                    <div className="divide-y divide-[#142033] rounded-lg border border-[#162235] bg-[#070D17] overflow-hidden">
                      {suggestedScalpCoins.slice(0, 6).map((coin, idx) => {
                        const isSelected = normalizedPinnedDraft === coin.symbol;
                        const isCurrentlyPinned =
                          pinnedScalpActive && portfolio.config.pinnedScalpSymbol === coin.symbol;
                        const isLeader = idx === 0;
                        const scorePct = Math.max(0, Math.min(100, coin.scalpScore));
                        return (
                          <div
                            key={coin.symbol}
                            className={`px-4 py-3 flex items-center justify-between gap-3 transition-colors ${
                              isSelected ? 'bg-[#0F1B2E]' : 'hover:bg-[#0B1525]'
                            }`}
                          >
                            <div className="min-w-0 flex-1 space-y-1.5">
                              <div className="flex flex-wrap items-center gap-2 text-xs">
                                <span
                                  className={`font-mono font-bold tabular-nums ${
                                    isLeader ? 'text-[#F0B90B]' : 'text-slate-500'
                                  }`}
                                >
                                  #{idx + 1}
                                </span>
                                <span className="font-mono font-bold text-white">
                                  {coin.baseAsset}/USDT
                                </span>
                                <span className="font-mono text-[11px] text-sky-300">
                                  · {coin.timeframe}
                                </span>
                                <span className="font-mono text-[11px] font-bold text-emerald-400 tabular-nums">
                                  · {coin.scalpScore}/100
                                </span>
                                {isLeader && (
                                  <span className="text-[11px] font-semibold text-[#F0B90B]">
                                    · {isAr ? 'المتصدرة' : 'Leader'}
                                  </span>
                                )}
                                {isCurrentlyPinned && (
                                  <span className="text-[11px] font-semibold text-emerald-300">
                                    · {isAr ? 'قيد التشغيل' : 'Active'}
                                  </span>
                                )}
                              </div>

                              <div className="h-1 w-full max-w-[200px] bg-[#131F31] rounded-full overflow-hidden">
                                <div
                                  className={`h-full ${isLeader ? 'bg-[#F0B90B]' : 'bg-emerald-400'}`}
                                  style={{ width: `${scorePct}%` }}
                                />
                              </div>

                              <div className="text-[11px] text-slate-400 truncate font-mono tabular-nums">
                                ${formatPrice(coin.price)} · Buy {coin.takerBuyPct.toFixed(0)}% · ATR{' '}
                                {coin.atrPct.toFixed(1)}% ·{' '}
                                <span className="text-slate-300 font-sans">
                                  {isAr ? coin.readinessAr : coin.readinessEn}
                                </span>
                              </div>
                            </div>

                            <div className="flex items-center gap-1.5 shrink-0">
                              <button
                                type="button"
                                onClick={() => setPinnedProfitDraft(coin.suggestedProfitPct)}
                                title={isAr ? 'اعتماد هامش الربح المقترح' : 'Adopt suggested margin'}
                                className="px-2.5 py-1.5 rounded-lg border border-[#1E2D47] bg-[#0B1220] hover:border-emerald-400/50 font-mono text-[11px] font-semibold text-emerald-300 tabular-nums whitespace-nowrap"
                              >
                                +{coin.suggestedProfitPct.toFixed(1)}%
                              </button>
                              <button
                                type="button"
                                onClick={() => onOpenChart(coin.symbol, coin.timeframe)}
                                className="p-1.5 rounded-lg border border-[#24344D] text-slate-300 hover:border-slate-500"
                                title={isAr ? 'عرض الشارت' : 'Chart'}
                                aria-label={isAr ? `شارت ${coin.symbol}` : `${coin.symbol} Chart`}
                              >
                                <LineChart className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  pinnedDraftEditedRef.current = true;
                                  setPinnedSymbolDraft(coin.symbol);
                                  void applyConfigUpdate({
                                    pinnedScalpAutoRotate: false,
                                    pinnedScalpSymbol: coin.symbol,
                                  });
                                }}
                                className={`px-3 py-1.5 rounded-lg text-[11px] font-bold whitespace-nowrap transition-colors ${
                                  isSelected && !smartAutoSelectOn
                                    ? 'bg-sky-500/20 border border-sky-400/60 text-sky-200'
                                    : 'bg-[#101C2F] border border-[#24344D] text-slate-200 hover:border-sky-400/50'
                                }`}
                              >
                                {isSelected && !smartAutoSelectOn
                                  ? isAr
                                    ? 'مثبتة'
                                    : 'Locked'
                                  : isAr
                                    ? 'تثبيت'
                                    : 'Pin'}
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>

                <div className="text-[11px] text-slate-500 pt-1">
                  {isAr
                    ? 'في الوضع التلقائي الذكي تُختار العملة آلياً ويُقتنص سعر دخولها؛ أو انقر "تثبيت" لاختيار عملة واحدة يدوياً.'
                    : 'Smart Auto mode picks top coins & snipes entry automatically; click Pin only to lock one pair manually.'}
                </div>
              </section>
            </div>

            {/* B3. Active Auto-Scalping Positions */}
            <section className="rounded-xl border border-[#1E293B] bg-[#0B1220] p-6 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#182436] pb-3.5">
                <div>
                  <h4 className="text-base font-bold text-white">
                    {isAr ? 'صفقات السكالبينغ النشطة حالياً' : 'Active Auto-Scalping Positions'}
                  </h4>
                  <p className="text-xs text-slate-400 mt-0.5">
                    {isAr
                      ? 'صفقات السكالبينغ الآلي المفتوحة حالياً بهامش الربح المخصص ومتابعة الخروج التلقائي'
                      : 'Open single-coin auto-scalp trades monitored continuously until margin target or stop'}
                  </p>
                </div>
                <div className="font-mono text-xs tabular-nums text-slate-400">
                  {openScalpPositions.length}/{portfolio.config.maxOpenPositions}
                </div>
              </div>

              {openScalpPositions.length === 0 ? (
                <div className="rounded-lg border border-dashed border-[#1E2D47] bg-[#070D17] p-6 flex items-center gap-3">
                  <Crosshair className="w-5 h-5 text-slate-500 shrink-0" />
                  <div>
                    <div className="text-sm font-semibold text-slate-200">
                      {isAr ? 'لا توجد صفقة سكالبينغ مفتوحة الآن' : 'No Active Auto-Scalp Position'}
                    </div>
                    <p className="text-xs text-slate-400 mt-0.5">
                      {scalpAutoActive
                        ? isAr
                          ? `المحرك يراقب ${activeScalpSymbol} وسيفتح دورة جديدة فور تحقق شروط الدخول.`
                          : `Monitoring ${activeScalpSymbol} and ready to open the next cycle on qualification.`
                        : isAr
                          ? 'اضغط "تشغيل السكالبينغ الآلي" لبدء التداول المستمر على العملة المحددة.'
                          : 'Click Start Auto-Scalp above to begin automated cycles on your selected coin.'}
                    </p>
                  </div>
                </div>
              ) : (
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                  {openScalpPositions.map((pos) => renderPositionCard(pos))}
                </div>
              )}
            </section>
          </div>
        );
      })()}

      {/* Collapsible Settings Bar */}
      {showSettingsDrawer && (
        <section className="rounded-xl border border-[#1E293B] bg-[#0B1220] p-5 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#182436] pb-3">
            <div className="text-xs font-semibold text-white">
              {isAr
                ? 'ضبط معايير الحماية وإدارة رأس المال والتداول الحقيقي (Spot Only)'
                : 'Spot Risk Guards, Execution & Strategy Parameters'}
            </div>
            <div className="flex items-center gap-2">
              {!confirmReset ? (
                <button
                  type="button"
                  onClick={() => setConfirmReset(true)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md border border-rose-500/30 text-xs font-medium text-rose-300 hover:bg-rose-500/10"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>{isAr ? 'تصفير المحفظة' : 'Reset Portfolio'}</span>
                </button>
              ) : (
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      void onResetPortfolio(balanceDraft);
                      setConfirmReset(false);
                    }}
                    className="px-3 py-1.5 rounded-md bg-rose-600 hover:bg-rose-500 text-xs font-bold text-white"
                  >
                    {isAr ? 'تأكيد التصفير' : 'Confirm'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmReset(false)}
                    className="px-3 py-1.5 rounded-md border border-slate-700 text-xs text-slate-300"
                  >
                    {isAr ? 'إلغاء' : 'Cancel'}
                  </button>
                </div>
              )}
            </div>
          </div>

          {/* Quantitative Protection Switches */}
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5 gap-3">
            <button
              type="button"
              onClick={() =>
                void applyConfigUpdate({ stopLossEnabled: !stopLossEnabled })
              }
              className={`rounded-lg border px-3.5 py-3 text-start transition-colors flex items-start justify-between gap-3 ${
                stopLossEnabled
                  ? 'border-rose-500/45 bg-rose-500/10'
                  : 'border-sky-500/35 bg-[#070D17]'
              }`}
            >
              <div className="space-y-0.5">
                <div className="text-xs font-semibold text-white">
                  {isAr ? 'وقف الخسارة (Spot SL)' : 'Optional Stop-Loss (Spot)'}
                </div>
                <p className="text-[11px] text-slate-400">
                  {stopLossEnabled
                    ? isAr
                      ? `مفعّل: يغلق الصفقة عند هبوط −${(portfolio.config.stopLossPct ?? 1.5).toFixed(1)}%.`
                      : `Active: closes trade at −${(portfolio.config.stopLossPct ?? 1.5).toFixed(1)}%.`
                    : isAr
                      ? 'محذوف افتراضياً لأن التداول Spot (الاحتفاظ بالعملة حتى الهدف).'
                      : 'Disabled by default for Spot trading (holds asset until target).'}
                </p>
              </div>
              <span
                className={`font-mono text-[11px] font-bold shrink-0 ${
                  stopLossEnabled ? 'text-rose-400' : 'text-sky-300'
                }`}
              >
                {stopLossEnabled ? 'ON' : 'OFF'}
              </span>
            </button>

            <button
              type="button"
              onClick={() =>
                void applyConfigUpdate({ trailingStopEnabled: !trailingEnabled })
              }
              className={`rounded-lg border px-3.5 py-3 text-start transition-colors flex items-start justify-between gap-3 ${
                trailingEnabled
                  ? 'border-emerald-500/45 bg-emerald-500/8'
                  : 'border-[#182436] bg-[#070D17]'
              }`}
            >
              <div className="space-y-0.5">
                <div className="text-xs font-semibold text-white">
                  {isAr ? 'الوقف المتحرك ونقطة التعادل' : 'Trailing Stop & Breakeven'}
                </div>
                <p className="text-[11px] text-slate-400">
                  {isAr
                    ? 'يرفع وقف الخسارة للتعادل عند 55% من الهدف ويؤمن الربح عند 85% تلقائياً.'
                    : 'Ratchets stop to breakeven at 55% of TP1 and trails gain at 85%.'}
                </p>
              </div>
              <span
                className={`font-mono text-[11px] font-bold shrink-0 ${
                  trailingEnabled ? 'text-emerald-400' : 'text-slate-500'
                }`}
              >
                {trailingEnabled ? 'ON' : 'OFF'}
              </span>
            </button>

            <button
              type="button"
              onClick={() =>
                void applyConfigUpdate({ respectBtcGuard: !respectBtcGuard })
              }
              className={`rounded-lg border px-3.5 py-3 text-start transition-colors flex items-start justify-between gap-3 ${
                respectBtcGuard
                  ? 'border-emerald-500/45 bg-emerald-500/8'
                  : 'border-[#182436] bg-[#070D17]'
              }`}
            >
              <div className="space-y-0.5">
                <div className="text-xs font-semibold text-white">
                  {isAr ? 'حماية اتجاه البيتكوين (BTC Guard)' : 'BTC Regime Altcoin Guard'}
                </div>
                <p className="text-[11px] text-slate-400">
                  {isAr
                    ? 'يوقف دخول العملات البديلة أثناء هبوط BTC الحاد ويرفع معيار الجودة وقت الحذر.'
                    : 'Pauses altcoin entries during BTC Risk-Off dumps and raises score threshold on Caution.'}
                </p>
              </div>
              <span
                className={`font-mono text-[11px] font-bold shrink-0 ${
                  respectBtcGuard ? 'text-emerald-400' : 'text-slate-500'
                }`}
              >
                {respectBtcGuard ? 'ON' : 'OFF'}
              </span>
            </button>

            <button
              type="button"
              onClick={() =>
                void applyConfigUpdate({ useAdaptiveTargets: !adaptiveEnabled })
              }
              className={`rounded-lg border px-3.5 py-3 text-start transition-colors flex items-start justify-between gap-3 ${
                adaptiveEnabled
                  ? 'border-emerald-500/45 bg-emerald-500/8'
                  : 'border-[#182436] bg-[#070D17]'
              }`}
            >
              <div className="space-y-0.5">
                <div className="text-xs font-semibold text-white">
                  {isAr ? 'أهداف ووقف فني ديناميكي (ATR)' : 'Adaptive Technical SL / TP'}
                </div>
                <p className="text-[11px] text-slate-400">
                  {isAr
                    ? 'يمزج مستويات الدعوم والمقاومات الحقيقية مع سقف آمن حول نسبتك المحددة.'
                    : 'Blends chart structure & ATR levels bounded cleanly by your SL/TP targets.'}
                </p>
              </div>
              <span
                className={`font-mono text-[11px] font-bold shrink-0 ${
                  adaptiveEnabled ? 'text-emerald-400' : 'text-slate-500'
                }`}
              >
                {adaptiveEnabled ? 'ON' : 'OFF'}
              </span>
            </button>

            <button
              type="button"
              onClick={() =>
                void applyConfigUpdate({ intelligentRotationEnabled: !intelligentRotationEnabled })
              }
              className={`rounded-lg border px-3.5 py-3 text-start transition-colors flex items-start justify-between gap-3 ${
                intelligentRotationEnabled
                  ? 'border-emerald-500/45 bg-emerald-500/8'
                  : 'border-[#182436] bg-[#070D17]'
              }`}
            >
              <div className="space-y-0.5">
                <div className="text-xs font-semibold text-white flex items-center gap-1.5">
                  <RefreshCw
                    className={`w-3.5 h-3.5 ${
                      intelligentRotationEnabled ? 'text-emerald-400' : 'text-slate-400'
                    }`}
                  />
                  <span>
                    {isAr
                      ? 'التدوير الذكي (Intelligent Rotation)'
                      : 'Enable Intelligent Rotation'}
                  </span>
                </div>
                <p className="text-[11px] text-slate-400">
                  {isAr
                    ? 'التبديل الذكي بين العملات عند تحقق هدف الربح من مركز الفرص الذكية (محاكاة فقط).'
                    : 'Intelligent candidate rotation upon reaching profit target using Opportunity Intelligence (Paper only).'}
                </p>
              </div>
              <span
                className={`font-mono text-[11px] font-bold shrink-0 ${
                  intelligentRotationEnabled ? 'text-emerald-400' : 'text-slate-500'
                }`}
              >
                {intelligentRotationEnabled ? 'ON' : 'OFF'}
              </span>
            </button>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 xl:grid-cols-10 gap-3">
            <label className="rounded-lg bg-[#070D17] border border-[#182436] px-3 py-2 text-[11px] text-slate-400">
              <span>{isAr ? 'نطاق الاستراتيجية' : 'Strategy Mode'}</span>
              <select
                value={currentMode}
                onChange={(e) =>
                  void applyConfigUpdate({
                    autoStrategyMode: e.target.value as PaperAutoStrategyMode,
                  })
                }
                className="mt-1.5 w-full bg-transparent font-semibold text-white outline-none text-xs"
              >
                <option value="smart_confluence" className="bg-[#0B1220]">
                  {isAr ? 'الاستراتيجية الشاملة' : 'Unified Spot'}
                </option>
                <option value="scalping_strict" className="bg-[#0B1220]">
                  {isAr ? 'سكالبينغ صارم' : 'Strict Scalping'}
                </option>
                <option value="pre_explosion" className="bg-[#0B1220]">
                  {isAr ? 'ما قبل الانفجار' : 'Pre-Explosion'}
                </option>
                <option value="breakout_momentum" className="bg-[#0B1220]">
                  {isAr ? 'اختراق وزخم' : 'Breakout & Mom.'}
                </option>
              </select>
            </label>

            <label className="rounded-lg bg-[#070D17] border border-[#182436] px-3 py-2 text-[11px] text-slate-400">
              <span>{isAr ? 'حد التقييم للدخول' : 'Min Score'}</span>
              <input
                type="number"
                min={60}
                max={95}
                value={minScoreDraft}
                onChange={(e) => setMinScoreDraft(Number(e.target.value))}
                onBlur={() =>
                  void applyConfigUpdate({
                    minEntryScore: Math.max(60, Math.min(95, Math.round(minScoreDraft || 72))),
                  })
                }
                className="mt-1 w-full bg-transparent font-mono font-bold text-sm text-sky-300 outline-none"
              />
            </label>

            <label className="rounded-lg bg-[#070D17] border border-[#182436] px-3 py-2 text-[11px] text-slate-400">
              <span>{isAr ? 'مبلغ الصفقة $' : 'Trade Size $'}</span>
              <input
                type="number"
                min={10}
                max={100000}
                value={amountDraft}
                onChange={(e) => setAmountDraft(Number(e.target.value))}
                onBlur={() =>
                  void applyConfigUpdate({
                    positionSizeUsd: Math.max(10, Math.min(100000, amountDraft || 100)),
                  })
                }
                className="mt-1 w-full bg-transparent font-mono font-bold text-sm text-white outline-none"
              />
            </label>

            <label className="rounded-lg bg-[#070D17] border border-[#182436] px-3 py-2 text-[11px] text-slate-400">
              <span>{isAr ? 'أقصى أمر حقيقي $' : 'Max Order $'}</span>
              <input
                type="number"
                min={10}
                max={5000}
                value={maxSingleOrderDraft}
                onChange={(e) => setMaxSingleOrderDraft(Number(e.target.value))}
                onBlur={() =>
                  void applyConfigUpdate({
                    maxSingleOrderUsd: Math.max(10, Math.min(5000, maxSingleOrderDraft || 250)),
                  })
                }
                className="mt-1 w-full bg-transparent font-mono font-bold text-sm text-amber-300 outline-none"
              />
            </label>

            <label className="rounded-lg bg-[#070D17] border border-[#182436] px-3 py-2 text-[11px] text-slate-400">
              <span>{isAr ? 'حد الخسارة اليومي $' : 'Daily Loss Stop $'}</span>
              <input
                type="number"
                min={5}
                max={5000}
                value={dailyLossDraft}
                onChange={(e) => setDailyLossDraft(Number(e.target.value))}
                onBlur={() =>
                  void applyConfigUpdate({
                    dailyLossLimitUsd: Math.max(5, Math.min(5000, dailyLossDraft || 50)),
                  })
                }
                className="mt-1 w-full bg-transparent font-mono font-bold text-sm text-rose-300 outline-none"
              />
            </label>

            <label className="rounded-lg bg-[#070D17] border border-[#182436] px-3 py-2 text-[11px] text-slate-400">
              <span>{isAr ? 'هدف الربح %' : 'Target %'}</span>
              <input
                type="number"
                min={0.1}
                max={20}
                step={0.1}
                value={targetDraft}
                onChange={(e) => setTargetDraft(Number(e.target.value))}
                onBlur={() =>
                  void applyConfigUpdate({
                    targetProfitPct: Math.max(0.1, Math.min(20, targetDraft || 2)),
                  })
                }
                className="mt-1 w-full bg-transparent font-mono font-bold text-sm text-emerald-400 outline-none"
              />
            </label>

            <label className={`rounded-lg bg-[#070D17] border border-[#182436] px-3 py-2 text-[11px] text-slate-400 ${!stopLossEnabled ? 'opacity-60' : ''}`}>
              <span>{isAr ? 'وقف الخسارة %' : 'Stop %'}</span>
              <input
                type="number"
                min={0.1}
                max={15}
                step={0.1}
                disabled={!stopLossEnabled}
                value={stopDraft}
                onChange={(e) => setStopDraft(Number(e.target.value))}
                onBlur={() =>
                  void applyConfigUpdate({
                    stopLossPct: Math.max(0.1, Math.min(15, stopDraft || 1.5)),
                  })
                }
                className="mt-1 w-full bg-transparent font-mono font-bold text-sm text-rose-400 outline-none disabled:cursor-not-allowed"
              />
            </label>

            <label className="rounded-lg bg-[#070D17] border border-[#182436] px-3 py-2 text-[11px] text-slate-400">
              <span>{isAr ? 'أقصى صفقات معاً' : 'Max Open'}</span>
              <input
                type="number"
                min={1}
                max={5}
                value={maxOpenDraft}
                onChange={(e) => setMaxOpenDraft(Number(e.target.value))}
                onBlur={() =>
                  void applyConfigUpdate({
                    maxOpenPositions: Math.max(1, Math.min(5, Math.round(maxOpenDraft || 1))),
                  })
                }
                className="mt-1 w-full bg-transparent font-mono font-bold text-sm text-white outline-none"
              />
            </label>

            <label className="rounded-lg bg-[#070D17] border border-[#182436] px-3 py-2 text-[11px] text-slate-400">
              <span>{isAr ? 'تهدئة الخسارة (د)' : 'SL Cooldown (m)'}</span>
              <input
                type="number"
                min={0}
                max={120}
                value={lossCooldownDraft}
                onChange={(e) => setLossCooldownDraft(Number(e.target.value))}
                onBlur={() =>
                  void applyConfigUpdate({
                    lossCooldownMinutes: Math.max(
                      0,
                      Math.min(120, Math.round(lossCooldownDraft ?? 15))
                    ),
                  })
                }
                className="mt-1 w-full bg-transparent font-mono font-bold text-sm text-amber-200 outline-none"
              />
            </label>

            <label className="rounded-lg bg-[#070D17] border border-[#182436] px-3 py-2 text-[11px] text-slate-400">
              <span>{isAr ? 'الرصيد / الرسوم %' : 'Start $ / Fee %'}</span>
              <div className="mt-1 flex items-center gap-1 font-mono text-sm font-bold">
                <input
                  type="number"
                  min={100}
                  max={1000000}
                  value={balanceDraft}
                  onChange={(e) => setBalanceDraft(Number(e.target.value))}
                  onBlur={() =>
                    void applyConfigUpdate({
                      startingBalanceUsd: Math.max(100, Math.min(1000000, balanceDraft || 1000)),
                    })
                  }
                  className="w-16 bg-transparent text-white outline-none"
                />
                <span className="text-slate-600">/</span>
                <input
                  type="number"
                  min={0}
                  max={1}
                  step={0.01}
                  value={feeDraft}
                  onChange={(e) => setFeeDraft(Number(e.target.value))}
                  onBlur={() =>
                    void applyConfigUpdate({
                      feePct: Math.max(0, Math.min(1, feeDraft || 0)),
                    })
                  }
                  className="w-12 bg-transparent text-amber-300 outline-none"
                />
              </div>
            </label>
          </div>
        </section>
      )}

      {/* Workspace A: Isolated General Auto-Trading */}
      {workspaceTab === 'general' && (
        <div className="space-y-6">
          {/* A1. General Auto-Trading Command, Strategy Selector & 5-Stage Funnel */}
          <section className="rounded-xl border border-[#1E293B] bg-[#0B1220] p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[#182436] pb-4">
              <div className="flex items-start gap-3 min-w-0">
                <Radar
                  className={`w-5 h-5 shrink-0 mt-0.5 ${
                    generalAutoActive ? 'text-emerald-400' : 'text-sky-400'
                  }`}
                />
                <div className="min-w-0">
                  <h3 className="text-base font-bold text-white tracking-tight">
                    {isAr
                      ? 'وحدة التداول الآلي العام (متعدد العملات)'
                      : 'General Automated Spot Engine (Market-Wide)'}
                  </h3>
                  <div className="flex flex-wrap items-center gap-2 text-xs text-slate-400 mt-0.5">
                    <span>{formatModeLabel(currentMode, isAr)}</span>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono tabular-nums">
                      {isAr
                        ? `تقييم ${currentMinScore}+ · حد ${portfolio.config.maxOpenPositions} صفقة`
                        : `Min ${currentMinScore}+ · Max ${portfolio.config.maxOpenPositions} open`}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span className={generalAutoActive ? 'text-emerald-400 font-semibold' : 'text-slate-400'}>
                      {generalAutoActive
                        ? isAr
                          ? 'نشط الآن'
                          : 'Running'
                        : pinnedScalpActive
                          ? isAr
                            ? 'متوقف (السكالبينغ الفردي نشط في التبويب الثاني)'
                            : 'Paused (Auto-Scalp active in other tab)'
                          : isAr
                            ? 'متوقف'
                            : 'Standby'}
                    </span>
                  </div>
                </div>
              </div>

              <button
                type="button"
                onClick={() => {
                  if (generalAutoActive) {
                    void applyConfigUpdate({ autoTradingEnabled: false });
                    return;
                  }
                  if (!balanceGateStatus.ok) {
                    if (isLiveMode && (!binanceSpotStatus?.configured || !binanceSpotStatus?.canTrade)) {
                      setShowApiKeyModal(true);
                    }
                    setActionMsg({
                      ok: false,
                      text: isAr ? balanceGateStatus.reasonAr : balanceGateStatus.reasonEn,
                    });
                    return;
                  }
                  void applyConfigUpdate({
                    autoTradingEnabled: true,
                    pinnedScalpEnabled: false,
                  });
                }}
                disabled={!generalAutoActive && !balanceGateStatus.ok}
                aria-pressed={generalAutoActive}
                className={`inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-bold transition-colors whitespace-nowrap shrink-0 ${
                  generalAutoActive
                    ? 'bg-rose-500/15 border border-rose-400/50 text-rose-200 hover:bg-rose-500/25'
                    : !balanceGateStatus.ok
                      ? 'bg-slate-800 border border-rose-500/40 text-slate-400 cursor-not-allowed'
                      : isLiveMode
                        ? 'bg-[#F0B90B] text-[#140E02] hover:bg-[#dca709]'
                        : 'bg-[#10B981] text-[#04140E] hover:bg-[#0ea271]'
                }`}
              >
                {generalAutoActive ? (
                  <>
                    <Square className="w-3.5 h-3.5 fill-current" />
                    <span>{isAr ? 'إيقاف التداول العام' : 'Stop General Auto-Trade'}</span>
                  </>
                ) : (
                  <>
                    <Play className="w-3.5 h-3.5 fill-current" />
                    <span>
                      {isLiveMode
                        ? isAr
                          ? 'تشغيل التداول العام الحقيقي'
                          : 'Start Live General Auto-Trade'
                        : isAr
                          ? 'تشغيل التداول الآلي العام'
                          : 'Start General Auto-Trade'}
                    </span>
                  </>
                )}
              </button>
            </div>

            {/* Strategy Quick Switcher + Live 5-Stage Auto Execution Funnel */}
            <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-1.5">
                {strategyModes.map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => void applyConfigUpdate({ autoStrategyMode: m.id })}
                    className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors whitespace-nowrap ${
                      currentMode === m.id
                        ? 'border-sky-400/60 bg-sky-500/15 text-sky-200'
                        : 'border-[#162235] bg-[#070D17] text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    {isAr ? m.ar : m.en}
                  </button>
                ))}
              </div>

              <div className="flex flex-wrap items-center gap-3 text-[11px] font-mono tabular-nums">
                <span className="text-slate-400">
                  {isAr ? 'قمع الفحص الآلي:' : 'Engine Funnel:'}
                </span>
                <span className="text-slate-200">
                  {isAr ? 'ممسوحة' : 'Scan'} {autoTradingStatus?.scannedResults ?? scanResults.length}
                </span>
                <span className="text-slate-600" aria-hidden="true">→</span>
                <span className="text-sky-300">
                  {isAr ? 'مؤهلة' : 'Qual'} {autoTradingStatus?.strategyQualified ?? 0}
                </span>
                <span className="text-slate-600" aria-hidden="true">→</span>
                <span className="text-amber-300">
                  {isAr ? 'طازجة' : 'Fresh'} {autoTradingStatus?.freshTickers ?? 0}
                </span>
                <span className="text-slate-600" aria-hidden="true">→</span>
                <span className="text-emerald-300">
                  {isAr ? 'متطابقة' : 'Sync'} {autoTradingStatus?.priceAligned ?? 0}
                </span>
                <span className="text-slate-600" aria-hidden="true">→</span>
                <span className="text-emerald-400 font-bold">
                  {isAr ? 'جاهزة' : 'Ready'} {autoTradingStatus?.cooldownPassed ?? 0}
                </span>
              </div>
            </div>

            {/* Direct Target Profit % + Exact Exit Enforcement + Confirmed Strategy Loop Controls */}
            {(() => {
              const feePct = Number.isFinite(portfolio.config.feePct)
                ? Math.max(0, Number(portfolio.config.feePct))
                : 0.1;
              const safeTargetPct = Number.isFinite(targetDraft)
                ? Math.max(0.8, Math.min(20, targetDraft))
                : 2.0;
              const estNetPct = Number((safeTargetPct - feePct * 2).toFixed(2));
              const estNetUsd = Number(((effectiveOrderUsd * estNetPct) / 100).toFixed(2));
              const quickGeneralTargets = [1.2, 1.5, 2.0, 3.0, 4.0, 5.0];

              return (
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-3">
                  {/* Target Profit % & Quick Presets */}
                  <div className="lg:col-span-5 rounded-lg border border-[#162235] bg-[#070D17] px-4 py-3 space-y-2.5">
                    <div className="flex items-center justify-between gap-2 text-[11px]">
                      <span className="text-slate-400 font-medium">
                        {isAr ? 'نسبة ربح الصفقة المحددة (%)' : 'Trade Profit Target (%)'}
                      </span>
                      <span className="font-mono tabular-nums text-emerald-400 font-semibold">
                        {isAr ? 'صافي' : 'Net'} {estNetPct >= 0 ? `+${estNetPct.toFixed(2)}%` : `${estNetPct.toFixed(2)}%`} (~+${Math.max(0, estNetUsd).toFixed(2)})
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <div className="flex items-baseline gap-1 rounded-md border border-[#1E2D47] bg-[#0B1220] px-2.5 py-1.5 w-24 shrink-0">
                        <input
                          type="number"
                          min={0.8}
                          max={20}
                          step={0.1}
                          value={targetDraft}
                          onChange={(e) => setTargetDraft(Number(e.target.value))}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                              void applyConfigUpdate({
                                targetProfitPct: Math.max(0.8, Math.min(20, Number(targetDraft) || 2)),
                              });
                            }
                          }}
                          onBlur={() =>
                            void applyConfigUpdate({
                              targetProfitPct: Math.max(0.8, Math.min(20, Number(targetDraft) || 2)),
                            })
                          }
                          className="w-full bg-transparent font-mono text-sm font-bold text-emerald-400 outline-none tabular-nums"
                        />
                        <span className="font-mono text-xs text-slate-400">%</span>
                      </div>

                      <div className="flex flex-wrap items-center gap-1">
                        {quickGeneralTargets.map((pct) => {
                          const active = Math.abs((portfolio.config.targetProfitPct ?? 2) - pct) < 0.05;
                          return (
                            <button
                              key={pct}
                              type="button"
                              onClick={() => {
                                setTargetDraft(pct);
                                void applyConfigUpdate({ targetProfitPct: pct });
                              }}
                              className={`px-2 py-1 rounded-md font-mono text-[11px] font-semibold border transition-colors tabular-nums ${
                                active
                                  ? 'border-emerald-400/60 bg-emerald-500/15 text-emerald-300'
                                  : 'border-[#182436] bg-[#0B1220] text-slate-400 hover:text-slate-200'
                              }`}
                            >
                              +{pct}%
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  </div>

                  {/* Exit Mode Toggle (Exact % vs Adaptive ATR) + Optional Spot Stop Loss */}
                  <div className="lg:col-span-4 rounded-lg border border-[#162235] bg-[#070D17] px-4 py-3 flex flex-col justify-between gap-2.5">
                    <div className="flex items-center justify-between gap-2 text-[11px]">
                      <span className="text-slate-400 font-medium">
                        {isAr ? 'إغلاق الربح ووقف الخسارة' : 'Exit & Optional Spot SL'}
                      </span>
                      <div className="flex items-center gap-1.5 font-mono tabular-nums">
                        <button
                          type="button"
                          onClick={() =>
                            void applyConfigUpdate({ stopLossEnabled: !stopLossEnabled })
                          }
                          className={`px-2 py-0.5 rounded border text-[10px] font-bold transition-colors whitespace-nowrap ${
                            stopLossEnabled
                              ? 'border-rose-400/60 bg-rose-500/15 text-rose-300'
                              : 'border-sky-400/40 bg-sky-500/10 text-sky-300'
                          }`}
                        >
                          {stopLossEnabled
                            ? isAr
                              ? 'SL مفعّل'
                              : 'SL ON'
                            : isAr
                              ? 'بدون وقف · تفعيل'
                              : 'No SL · Enable'}
                        </button>
                        {stopLossEnabled && (
                          <>
                            <input
                              type="number"
                              min={0.3}
                              max={15}
                              step={0.1}
                              value={stopDraft}
                              onChange={(e) => setStopDraft(Number(e.target.value))}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') {
                                  void applyConfigUpdate({
                                    stopLossPct: Math.max(0.3, Math.min(15, Number(stopDraft) || 1.5)),
                                  });
                                }
                              }}
                              onBlur={() =>
                                void applyConfigUpdate({
                                  stopLossPct: Math.max(0.3, Math.min(15, Number(stopDraft) || 1.5)),
                                })
                              }
                              className="w-12 rounded border border-[#1E2D47] bg-[#0B1220] px-1.5 py-0.5 text-center font-bold text-rose-300 text-xs outline-none"
                            />
                            <span className="text-slate-500">%</span>
                          </>
                        )}
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-1.5">
                      <button
                        type="button"
                        onClick={() => void applyConfigUpdate({ useAdaptiveTargets: false })}
                        className={`px-2.5 py-1.5 rounded-md border text-[11px] font-semibold transition-colors whitespace-nowrap ${
                          !adaptiveEnabled
                            ? 'border-emerald-400/60 bg-emerald-500/15 text-emerald-300'
                            : 'border-[#182436] bg-[#0B1220] text-slate-400 hover:text-slate-200'
                        }`}
                      >
                        {isAr ? 'نسبة ثابتة بالضبط' : 'Exact Target %'}
                      </button>
                      <button
                        type="button"
                        onClick={() => void applyConfigUpdate({ useAdaptiveTargets: true })}
                        className={`px-2.5 py-1.5 rounded-md border text-[11px] font-semibold transition-colors whitespace-nowrap ${
                          adaptiveEnabled
                            ? 'border-sky-400/60 bg-sky-500/15 text-sky-200'
                            : 'border-[#182436] bg-[#0B1220] text-slate-400 hover:text-slate-200'
                        }`}
                      >
                        {isAr ? 'أهداف فنية ATR' : 'Adaptive ATR'}
                      </button>
                    </div>
                  </div>

                  {/* Verified Post-Profit Re-Hunt Loop Summary */}
                  <div className="lg:col-span-3 rounded-lg border border-[#162235] bg-[#070D17] px-4 py-3 flex flex-col justify-between gap-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] font-medium text-slate-300 flex items-center gap-1.5">
                        <Repeat className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                        <span>{isAr ? 'حلقة الصفقات المؤكدة' : 'Confirmed Auto-Loop'}</span>
                      </span>
                      <span className="font-mono text-[11px] font-bold text-emerald-400">
                        {isAr ? 'مفعّل' : 'AUTO'}
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-400 leading-relaxed">
                      {!adaptiveEnabled
                        ? isAr
                          ? `يفتح أقوى صفقة مؤكدة، يغلق 100% عند +${safeTargetPct.toFixed(1)}%، ثم يبحث فوراً عن التالية.`
                          : `Opens #1 confirmed setup, closes 100% at +${safeTargetPct.toFixed(1)}%, then hunts next.`
                        : isAr
                          ? `يفتح أقوى صفقة مؤكدة، يغلق 100% عند الهدف الفني (≥+${safeTargetPct.toFixed(1)}%)، ثم يبحث عن التالية.`
                          : `Opens #1 confirmed setup, closes 100% at technical TP (≥+${safeTargetPct.toFixed(1)}%), then hunts next.`}
                    </p>
                  </div>
                </div>
              );
            })()}

            {renderConditionScannerStrip()}

            {/* Engine Live Status Reason + Waiting Entry Target + Rejection Summary */}
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs rounded-lg bg-[#070D17] border border-[#142033] px-3.5 py-2.5">
              <div className="flex items-center gap-2 min-w-0">
                <Activity
                  className={`w-3.5 h-3.5 shrink-0 ${
                    generalAutoActive ? 'text-emerald-400' : 'text-slate-500'
                  }`}
                />
                <span className="text-slate-300 truncate">
                  {autoTradingStatus?.lastError
                    ? autoTradingStatus.lastError
                    : generalAutoActive && autoTradingStatus?.lastSkipReason
                      ? autoTradingStatus.lastSkipReason
                      : isAr
                        ? conditionScannerStatus.reasonAr
                        : conditionScannerStatus.reasonEn}
                </span>
              </div>

              {autoTradingStatus?.waitingEntryTarget && (
                <div className="flex items-center gap-2 font-mono text-[11px] tabular-nums text-sky-300 shrink-0">
                  <span>{autoTradingStatus.waitingEntryTarget.symbol}</span>
                  <span aria-hidden="true">·</span>
                  <span>
                    {isAr ? 'الحالي' : 'Now'} ${formatPrice(autoTradingStatus.waitingEntryTarget.livePrice)}
                  </span>
                  <span aria-hidden="true">→</span>
                  <span className="text-emerald-300 font-semibold">
                    {isAr ? 'سعر الدخول' : 'Entry'} ${formatPrice(autoTradingStatus.waitingEntryTarget.entryPrice)}
                  </span>
                  <span className="text-amber-300">
                    ({autoTradingStatus.waitingEntryTarget.distancePct >= 0 ? '+' : ''}
                    {autoTradingStatus.waitingEntryTarget.distancePct.toFixed(2)}%)
                  </span>
                </div>
              )}

              <div className="flex flex-wrap items-center gap-3 text-[11px] font-mono tabular-nums text-slate-400 shrink-0">
                <span>
                  {isAr ? 'وقف متحرك:' : 'Trail:'}{' '}
                  <strong className={trailingEnabled ? 'text-emerald-400' : 'text-slate-500'}>
                    {trailingEnabled ? 'ON' : 'OFF'}
                  </strong>
                </span>
                <span>
                  {isAr ? 'إغلاق:' : 'Exit:'}{' '}
                  <strong className={!adaptiveEnabled ? 'text-emerald-400' : 'text-sky-300'}>
                    {!adaptiveEnabled
                      ? `${(portfolio.config.targetProfitPct ?? 2).toFixed(1)}%`
                      : `ATR ≥${(portfolio.config.targetProfitPct ?? 2).toFixed(1)}%`}
                  </strong>
                </span>
                {filterSummary && (
                  <span className="text-slate-500">
                    {isAr
                      ? `مستبعد: ${filterSummary.mtfOrChop} تذبذب · ${filterSummary.chasingOrTrap} مطاردة/تصريف · ${filterSummary.btcBlocked} درع BTC`
                      : `Filtered: ${filterSummary.mtfOrChop} chop · ${filterSummary.chasingOrTrap} trap · ${filterSummary.btcBlocked} BTC`}
                  </span>
                )}
              </div>
            </div>
          </section>

          {/* A2. General Active Spot Positions */}
          <section className="rounded-xl border border-[#1E293B] bg-[#0B1220] p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#182436] pb-3.5">
              <div>
                <h3 className="text-base font-bold text-white">
                  {isAr ? 'الصفقات النشطة — التداول العام (Spot)' : 'Active General Spot Positions'}
                </h3>
                <p className="text-xs text-slate-400 mt-0.5">
                  {isAr
                    ? 'مراقبة لحظية للربح والخسارة وتحديث تلقائي للوقف المتحرك والأهداف'
                    : 'Real-time PnL monitoring with trailing breakeven protection and automated exit'}
                </p>
              </div>
              <div className="flex items-center gap-3 font-mono text-xs tabular-nums text-slate-400">
                {liveClosedSummary.open > 0 && (
                  <span className="text-[#F0B90B] font-semibold">
                    {isAr ? `حقيقية: ${liveClosedSummary.open}` : `Live: ${liveClosedSummary.open}`}
                  </span>
                )}
                <span>
                  {openGeneralPositions.length}/{portfolio.config.maxOpenPositions}
                </span>
              </div>
            </div>

            {openGeneralPositions.length === 0 ? (
              <div className="rounded-lg border border-dashed border-[#1E2D47] bg-[#070D17] p-6 flex items-center gap-3">
                <LineChart className="w-5 h-5 text-slate-500 shrink-0" />
                <div>
                  <div className="text-sm font-semibold text-slate-200">
                    {isAr ? 'لا توجد صفقة عامة مفتوحة حالياً' : 'No Active General Spot Trade'}
                  </div>
                  <p className="text-xs text-slate-400 mt-0.5">
                    {generalAutoActive
                      ? isAr
                        ? 'المحرك يراقب التحليلات وسينفذ أقوى صفقة آلياً فور تحقق جميع الشروط والأركان الستة.'
                        : 'Auto-engine is monitoring the market and will execute once the top setup qualifies.'
                      : isAr
                        ? 'شغّل التداول الآلي العام أعلاه أو نفّذ يدوياً من #1 أقوى صفقة مرشحة أدناه.'
                        : 'Start General Auto-Trade above or enter manually from #1 candidate below.'}
                  </p>
                </div>
              </div>
            ) : (
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                {openGeneralPositions.map((pos) => renderPositionCard(pos))}
              </div>
            )}
          </section>

          {/* A3. Side-by-Side: #1 Strongest Trade + Runner-Up Top Opportunities */}
          <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-stretch">
            <section className="xl:col-span-7 rounded-xl border border-[#1E293B] bg-[#0B1220] p-6 flex flex-col justify-between gap-4">
              <div className="space-y-4">
                <div className="flex items-center justify-between gap-2 border-b border-[#182436] pb-3.5">
                  <div className="flex items-center gap-2.5">
                    <Radar className="w-4 h-4 text-emerald-400 shrink-0" />
                    <div>
                      <h3 className="text-base font-bold text-white">
                        {isAr ? '#1 أقوى صفقة مرشحة الآن' : '#1 Unified Spot Selection'}
                      </h3>
                      <p className="text-xs text-slate-400 mt-0.5">
                        {isAr
                          ? 'الأعلى تقييماً عبر الأركان الستة ومصائد السيولة وتدفق الأوامر'
                          : 'Highest-conviction Spot pair verified across all 6 safety pillars'}
                      </p>
                    </div>
                  </div>
                  {strongestOpportunity && (
                    <div className="text-end font-mono tabular-nums shrink-0">
                      <div className="text-lg font-bold text-emerald-400">
                        {strongestOpportunity.compositeScore}/100
                      </div>
                      <div className="text-[11px] text-slate-400">
                        Rel {strongestOpportunity.reliabilityScore}%
                      </div>
                    </div>
                  )}
                </div>

                {!strongestOpportunity ? (
                  <div className="rounded-lg border border-dashed border-[#1E2D47] bg-[#070D17] p-8 text-center space-y-3">
                    <Radar className="w-6 h-6 text-slate-500 mx-auto" />
                    <div className="text-sm font-semibold text-slate-200">
                      {isAr ? 'لا توجد فرصة Spot مطابقة لكل الشروط حالياً' : 'No Qualified Spot Setup Right Now'}
                    </div>
                    <p className="text-xs text-slate-400 max-w-sm mx-auto">
                      {isAr
                        ? 'المستكشف ينتظر تطابق الموثوقية والسيولة وتدفق الشراء الحقيقي ودرع البيتكوين.'
                        : 'Waiting for reliability, Spot liquidity, buyer flow, and BTC guard alignment.'}
                    </p>
                    {onTriggerScan && (
                      <button
                        type="button"
                        onClick={handleScanNow}
                        disabled={scanningNow}
                        className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#10B981] text-[#04140E] text-xs font-bold hover:bg-[#0ea271] disabled:opacity-60"
                      >
                        <RefreshCw className={`w-3.5 h-3.5 ${scanningNow ? 'animate-spin' : ''}`} />
                        <span>{isAr ? 'تحديث الفحص الآن' : 'Scan Market'}</span>
                      </button>
                    )}
                  </div>
                ) : (
                  <div className="space-y-4">
                    {(() => {
                      const netPct =
                        strongestOpportunity.netExpectedTp1Pct ??
                        strongestOpportunity.expectedTp1Pct - ((portfolio.config.feePct ?? 0.1) * 2 + 0.1);
                      const estNetUsd = (effectiveOrderUsd * netPct) / 100;
                      return (
                        <>
                          <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[#162235] bg-[#070D17] p-4">
                            <div className="space-y-1 min-w-0">
                              <div className="flex flex-wrap items-center gap-2">
                                <span className="font-mono text-xl font-bold text-white">
                                  {strongestOpportunity.baseAsset}/USDT
                                </span>
                                <span className="text-xs font-mono text-sky-300">
                                  · {strongestOpportunity.timeframe}
                                </span>
                                <span className="text-xs text-emerald-400 font-medium">
                                  · {isAr ? strongestOpportunity.strategyLabelAr : strongestOpportunity.strategyLabelEn}
                                </span>
                              </div>
                              <div className="text-xs text-slate-400 truncate">
                                {isAr ? strongestOpportunity.reasonAr : strongestOpportunity.reasonEn}
                              </div>
                            </div>

                            <div className="text-end font-mono tabular-nums shrink-0">
                              <div className="text-base font-bold text-white">
                                ${formatPrice(strongestOpportunity.price)}
                              </div>
                              <div className="text-xs text-emerald-400">
                                {isAr ? 'صافي TP1:' : 'Net TP1:'} +{netPct.toFixed(2)}% (~+${estNetUsd.toFixed(2)}) · R:R 1:
                                {strongestOpportunity.riskRewardRatio.toFixed(1)}
                              </div>
                            </div>
                          </div>

                          {/* Technical Price Plan Strip */}
                          <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 rounded-lg border border-[#162235] bg-[#070D17] p-3.5 font-mono text-xs tabular-nums">
                            <div>
                              <div className="text-[10px] text-slate-500">{isAr ? 'دخول مرجعي' : 'Entry'}</div>
                              <div className="text-white font-semibold mt-0.5">
                                ${formatPrice(strongestOpportunity.entryPrice)}
                              </div>
                            </div>
                            <div>
                              <div className="text-[10px] text-rose-400">
                                SL (−{strongestOpportunity.riskPct.toFixed(1)}%)
                              </div>
                              <div className="text-rose-300 font-semibold mt-0.5">
                                ${formatPrice(strongestOpportunity.stopLoss)}
                              </div>
                            </div>
                            <div>
                              <div className="text-[10px] text-emerald-400">
                                TP1 (+{strongestOpportunity.expectedTp1Pct.toFixed(1)}%)
                              </div>
                              <div className="text-emerald-300 font-semibold mt-0.5">
                                ${formatPrice(strongestOpportunity.tp1)}
                              </div>
                            </div>
                            <div>
                              <div className="text-[10px] text-slate-400">TP2</div>
                              <div className="text-emerald-200 font-semibold mt-0.5">
                                ${formatPrice(strongestOpportunity.tp2)}
                              </div>
                            </div>
                            <div>
                              <div className="text-[10px] text-slate-400">
                                TP3 (+{strongestOpportunity.expectedTp3Pct.toFixed(1)}%)
                              </div>
                              <div className="text-emerald-200 font-semibold mt-0.5">
                                ${formatPrice(strongestOpportunity.tp3)}
                              </div>
                            </div>
                          </div>
                        </>
                      );
                    })()}

                    {/* 6-Pillar Analysis Grid */}
                    {strongestOpportunity.pillars && strongestOpportunity.pillars.length > 0 && (
                      <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                        {strongestOpportunity.pillars.map((pillar) => (
                          <div
                            key={pillar.key}
                            className="rounded-lg border border-[#162235] bg-[#070D17] px-3 py-2.5 flex items-start gap-2"
                          >
                            {pillar.passed ? (
                              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0 mt-0.5" />
                            ) : (
                              <XCircle className="w-3.5 h-3.5 text-rose-400 shrink-0 mt-0.5" />
                            )}
                            <div className="min-w-0">
                              <div className="text-[11px] font-medium text-slate-200 truncate">
                                {isAr ? pillar.labelAr : pillar.labelEn}
                              </div>
                              <div className="font-mono text-[10px] tabular-nums text-slate-400 mt-0.5">
                                {pillar.detail}
                              </div>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </div>

              {strongestOpportunity && (
                <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-[#182436]">
                  <div
                    className={`text-xs font-medium ${
                      strongestOpportunity.eligibleForAuto
                        ? 'text-emerald-400'
                        : strongestOpportunity.eligibilityState === 'open'
                          ? 'text-sky-300'
                          : 'text-amber-300'
                    }`}
                  >
                    {isAr
                      ? strongestOpportunity.eligibilityReasonAr
                      : strongestOpportunity.eligibilityReasonEn}
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() =>
                        onOpenChart(strongestOpportunity.symbol, strongestOpportunity.timeframe)
                      }
                      className="px-3 py-2 rounded-lg border border-[#24344D] text-slate-200 hover:border-slate-500 text-xs font-medium whitespace-nowrap"
                    >
                      {isAr ? 'الشارت' : 'Chart'}
                    </button>
                    {armedBuySymbol === strongestOpportunity.symbol && (
                      <button
                        type="button"
                        onClick={() => setArmedBuySymbol(null)}
                        className="px-3 py-2 rounded-lg border border-slate-700 text-xs text-slate-300"
                      >
                        {isAr ? 'إلغاء' : 'Cancel'}
                      </button>
                    )}
                    {onOpenOpportunity && strongestOpportunity.eligibilityState !== 'open' && (
                      <button
                        type="button"
                        disabled={openingSymbol === strongestOpportunity.symbol}
                        onClick={() => void handleManualOpenOpp(strongestOpportunity)}
                        className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-bold whitespace-nowrap disabled:opacity-50 ${
                          armedBuySymbol === strongestOpportunity.symbol
                            ? 'bg-amber-300 text-[#120D02] ring-2 ring-amber-400/50'
                            : isLiveMode
                              ? 'bg-[#F0B90B] hover:bg-[#dca709] text-[#120D02]'
                              : 'bg-[#10B981] hover:bg-[#0ea271] text-[#04140E]'
                        }`}
                      >
                        <span>
                          {openingSymbol === strongestOpportunity.symbol
                            ? isAr
                              ? 'جارٍ التنفيذ...'
                              : 'Executing...'
                            : armedBuySymbol === strongestOpportunity.symbol
                              ? isAr
                                ? `تأكيد شراء $${effectiveOrderUsd.toFixed(0)} الآن`
                                : `Confirm $${effectiveOrderUsd.toFixed(0)} Buy`
                              : isLiveMode
                                ? isAr
                                  ? `شراء ماركت ($${effectiveOrderUsd.toFixed(0)})`
                                  : `Live Buy ($${effectiveOrderUsd.toFixed(0)})`
                                : isAr
                                  ? 'دخول Spot تجريبي'
                                  : 'Enter Spot Trade'}
                        </span>
                        <ArrowUpRight className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              )}
            </section>

            {/* Runner-Up Top Opportunities */}
            <section className="xl:col-span-5 rounded-xl border border-[#1E293B] bg-[#0B1220] p-6 flex flex-col justify-between gap-4">
              <div className="space-y-4">
                <div className="flex items-center justify-between gap-2 border-b border-[#182436] pb-3.5">
                  <div>
                    <h3 className="text-base font-bold text-white">
                      {isAr ? 'الصفقات الأقوى التالية' : 'Next Strongest Spot Trades'}
                    </h3>
                    <p className="text-xs text-slate-400 mt-0.5">
                      {isAr
                        ? 'أفضل العملات المصنفة جاهزة للشراء الفوري أو المتابعة'
                        : 'Runner-up ranked pairs ready for immediate execution'}
                    </p>
                  </div>
                  <span className="font-mono text-xs tabular-nums text-slate-400">
                    {runnerUpOpportunities.length}
                  </span>
                </div>

                {runnerUpOpportunities.length === 0 ? (
                  <div className="rounded-lg border border-dashed border-[#1E2D47] bg-[#070D17] p-8 text-center text-xs text-slate-400">
                    {isAr
                      ? 'ستظهر الصفقات الأقوى التالية هنا بمجرد توفر أكثر من فرصة مؤهلة في الفحص.'
                      : 'Additional qualified opportunities will appear here alongside #1.'}
                  </div>
                ) : (
                  <div className="divide-y divide-[#142033] rounded-lg border border-[#162235] bg-[#070D17] overflow-hidden">
                    {runnerUpOpportunities.map((opp, idx) => (
                      <article
                        key={opp.symbol}
                        className="px-4 py-3 flex items-center justify-between gap-3 hover:bg-[#0B1525] transition-colors"
                      >
                        <div className="min-w-0 space-y-1">
                          <div className="flex items-center gap-2">
                            <span className="font-mono text-xs font-bold text-slate-500">
                              #{idx + 2}
                            </span>
                            <span className="font-mono text-sm font-bold text-white">
                              {opp.baseAsset}/USDT
                            </span>
                            <span className="font-mono text-[11px] text-sky-300">
                              · {opp.timeframe}
                            </span>
                            <span className="font-mono text-xs font-bold text-emerald-400 tabular-nums">
                              · {opp.compositeScore}
                            </span>
                            {!opp.eligibleForAuto && (
                              <span className="text-[10px] text-amber-300 truncate">
                                · {isAr ? opp.eligibilityReasonAr : opp.eligibilityReasonEn}
                              </span>
                            )}
                          </div>
                          <div className="text-[11px] text-slate-400 truncate">
                            {isAr ? opp.strategyLabelAr : opp.strategyLabelEn} ·{' '}
                            <span className="font-mono text-slate-300 tabular-nums">
                              ${formatPrice(opp.price)}
                            </span>{' '}
                            ·{' '}
                            <span className="font-mono text-emerald-400 tabular-nums">
                              {isAr ? 'صافي' : 'Net'} +
                              {(
                                opp.netExpectedTp1Pct ??
                                opp.expectedTp1Pct - ((portfolio.config.feePct ?? 0.1) * 2 + 0.1)
                              ).toFixed(1)}
                              %
                            </span>{' '}
                            · <span className="font-mono text-slate-400 tabular-nums">SL −{opp.riskPct.toFixed(1)}%</span>
                          </div>
                        </div>

                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            onClick={() => onOpenChart(opp.symbol, opp.timeframe)}
                            className="p-1.5 rounded-lg border border-[#24344D] text-slate-300 hover:border-slate-500"
                            title={isAr ? 'عرض الشارت' : 'View Chart'}
                            aria-label={isAr ? `شارت ${opp.symbol}` : `${opp.symbol} Chart`}
                          >
                            <LineChart className="w-3.5 h-3.5" />
                          </button>
                          {onOpenOpportunity && opp.eligibilityState !== 'open' && (
                            <button
                              type="button"
                              disabled={openingSymbol === opp.symbol}
                              onClick={() => void handleManualOpenOpp(opp)}
                              className={`px-3 py-1.5 rounded-lg text-[11px] font-bold whitespace-nowrap disabled:opacity-50 ${
                                armedBuySymbol === opp.symbol
                                  ? 'bg-amber-300 text-[#120D02]'
                                  : isLiveMode
                                    ? 'bg-[#F0B90B] hover:bg-[#dca709] text-[#120D02]'
                                    : 'bg-[#10B981] hover:bg-[#0ea271] text-[#04140E]'
                              }`}
                            >
                              {openingSymbol === opp.symbol
                                ? '...'
                                : armedBuySymbol === opp.symbol
                                  ? isAr
                                    ? 'تأكيد'
                                    : 'Confirm'
                                  : isLiveMode
                                    ? isAr
                                      ? 'شراء Market'
                                      : 'Buy Market'
                                    : isAr
                                      ? 'دخول'
                                      : 'Enter'}
                            </button>
                          )}
                        </div>
                      </article>
                    ))}
                  </div>
                )}
              </div>

              <div className="text-[11px] text-slate-500 pt-1">
                {isAr
                  ? 'يتم ترتيب الفرص تلقائياً حسب التوافق الفني وسيولة التداول الفوري.'
                  : 'Opportunities are dynamically ranked by confluence score and Spot liquidity.'}
              </div>
            </section>
          </div>
        </div>
      )}

      {/* 5. Portfolio Performance Summary, Strategy Validation & Equity Curve */}
      <section className="rounded-xl border border-[#1E293B] bg-[#0B1220] p-6 sm:p-8 space-y-6">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
          <div className="lg:col-span-5 flex justify-center lg:border-e lg:border-[#182436] lg:pe-6">
            <CircularProfitLossRing
              totalPnlPct={stats.totalPnlPct}
              totalPnlUsd={stats.totalPnlUsd}
              winRatePct={stats.winRatePct}
              wins={stats.winsCount}
              losses={stats.lossesCount}
              isLiveMode={isLiveMode}
              isAr={isAr}
            />
          </div>

          <div className="lg:col-span-7 space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#182436] pb-3">
              <div>
                <h3 className="text-base font-bold text-white flex items-center gap-2">
                  <TrendingUp className="w-4 h-4 text-emerald-400" />
                  <span>{isAr ? 'ملخص أداء المحفظة والنتائج' : 'Portfolio Performance Summary'}</span>
                </h3>
                <p className="text-xs text-slate-400 mt-0.5">
                  {liveClosedSummary.total > 0
                    ? isAr
                      ? `الصفقات الحقيقية: ${liveClosedSummary.total} (${liveClosedSummary.pnl >= 0 ? '+' : '−'}$${Math.abs(liveClosedSummary.pnl).toFixed(2)})`
                      : `Live Trades: ${liveClosedSummary.total} (${liveClosedSummary.pnl >= 0 ? '+' : '−'}$${Math.abs(liveClosedSummary.pnl).toFixed(2)})`
                    : isAr
                      ? 'إحصائيات الصفقات الفورية شاملة رسوم التداول'
                      : 'Spot trading metrics net of exchange commissions'}
                </p>
              </div>
              <span className="font-mono text-xs tabular-nums text-slate-400">
                {isAr
                  ? `${stats.closedTradesCount} منتهية · ${stats.openPositionsCount} نشطة`
                  : `${stats.closedTradesCount} closed · ${stats.openPositionsCount} active`}
              </span>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 gap-px bg-[#182436] rounded-xl overflow-hidden border border-[#182436]">
              <div className="bg-[#08101C] p-3.5">
                <div className="text-[11px] text-slate-400">
                  {isAr ? 'قيمة المحفظة الحالية' : 'Total Equity'}
                </div>
                <div className="mt-1 font-mono text-lg font-bold tabular-nums text-white">
                  ${stats.totalEquityUsd.toFixed(2)}
                </div>
              </div>

              <div className="bg-[#08101C] p-3.5">
                <div className="flex items-center justify-between gap-1 text-[11px] text-slate-400">
                  <span>
                    {isLiveMode && binanceSpotStatus?.usdtFreeBalance !== null && binanceSpotStatus?.usdtFreeBalance !== undefined
                      ? isAr
                        ? 'رصيد Binance الحر'
                        : 'Binance Free USDT'
                      : isAr
                        ? 'الرصيد المتاح (USDT)'
                        : 'Available Cash'}
                  </span>
                  {!isLiveMode && recentBalanceFlash && (
                    <span
                      className={`inline-flex items-center gap-0.5 font-mono text-[10px] font-bold tabular-nums transition-opacity duration-200 ${
                        recentBalanceFlash.isWin ? 'text-emerald-400' : 'text-rose-400'
                      }`}
                    >
                      {recentBalanceFlash.isWin ? (
                        <ArrowUpRight className="w-3 h-3" />
                      ) : (
                        <ArrowDownRight className="w-3 h-3" />
                      )}
                      {recentBalanceFlash.deltaUsd >= 0 ? '+' : '−'}${Math.abs(recentBalanceFlash.deltaUsd).toFixed(2)}
                    </span>
                  )}
                </div>
                <div className="mt-1 font-mono text-lg font-bold tabular-nums text-slate-200">
                  $
                  {isLiveMode && binanceSpotStatus?.usdtFreeBalance !== null && binanceSpotStatus?.usdtFreeBalance !== undefined
                    ? binanceSpotStatus.usdtFreeBalance.toFixed(2)
                    : stats.cashBalanceUsd.toFixed(2)}
                </div>
              </div>

              <div className="bg-[#08101C] p-3.5">
                <div className="text-[11px] text-slate-400">
                  {isAr ? 'الربح المحقق' : 'Realized PnL'}
                </div>
                <div
                  className={`mt-1 font-mono text-lg font-bold tabular-nums ${
                    stats.realizedPnlUsd >= 0 ? 'text-emerald-400' : 'text-rose-400'
                  }`}
                >
                  {stats.realizedPnlUsd >= 0 ? '+' : '−'}${Math.abs(stats.realizedPnlUsd).toFixed(2)}
                </div>
              </div>

              <div className="bg-[#08101C] p-3.5">
                <div className="text-[11px] text-slate-400">
                  {isAr ? 'العائد المفتوح (العائم)' : 'Unrealized PnL'}
                </div>
                <div
                  className={`mt-1 font-mono text-lg font-bold tabular-nums ${
                    stats.unrealizedPnlUsd >= 0 ? 'text-emerald-300' : 'text-rose-300'
                  }`}
                >
                  {stats.unrealizedPnlUsd >= 0 ? '+' : '−'}${Math.abs(stats.unrealizedPnlUsd).toFixed(2)}
                </div>
              </div>

              <div className="bg-[#08101C] p-3.5">
                <div className="text-[11px] text-slate-400">
                  {isAr ? 'معامل الربح / التراجع' : 'Profit Factor / DD'}
                </div>
                <div className="mt-1 font-mono text-base font-bold tabular-nums text-sky-300">
                  {stats.profitFactor >= 99 ? '∞' : stats.profitFactor.toFixed(2)}{' '}
                  <span className="text-xs font-normal text-amber-300">
                    ({stats.maxDrawdownPct.toFixed(1)}%)
                  </span>
                </div>
              </div>

              <div className="bg-[#08101C] p-3.5">
                <div className="text-[11px] text-slate-400">
                  {isAr ? 'إجمالي الرسوم المدفوعة' : 'Total Spot Fees'}
                </div>
                <div className="mt-1 font-mono text-lg font-bold tabular-nums text-amber-300">
                  ${stats.totalFeesPaidUsd.toFixed(2)}
                </div>
              </div>
            </div>

            {/* Real-Time Balance Change Visual Indicator (Paper Portfolio Settlements) */}
            {(() => {
              const recentTrades = closedPaperPositionsChronological.slice(-10);
              const latestSettled = recentTrades[recentTrades.length - 1] ?? null;
              const cumulativeDeltaUsd = Number(
                (stats.totalEquityUsd - stats.startingBalanceUsd).toFixed(2)
              );
              const cumulativeDeltaPct =
                stats.startingBalanceUsd > 0
                  ? Number(((cumulativeDeltaUsd / stats.startingBalanceUsd) * 100).toFixed(2))
                  : 0;
              const isCumulativePositive = cumulativeDeltaUsd >= 0;
              const maxAbsDelta = Math.max(
                1,
                ...recentTrades.map((t) => Math.abs(t.netPnlUsd))
              );
              const latestNet = latestSettled ? Number(latestSettled.netPnlUsd.toFixed(2)) : 0;
              const latestWin = latestNet >= 0;
              const balBeforeLatest = latestSettled
                ? Number((stats.cashBalanceUsd - latestNet).toFixed(2))
                : stats.cashBalanceUsd;

              return (
                <div
                  className="rounded-xl border border-[#182436] bg-[#08101C] px-4 py-3.5 space-y-3 transition-colors duration-200"
                  aria-label={isAr ? 'مؤشر تغير الرصيد اللحظي للمحفظة التجريبية' : 'Paper Portfolio Real-Time Balance Change Indicator'}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2 text-xs font-semibold text-white">
                      {isCumulativePositive ? (
                        <ArrowUpRight className="w-4 h-4 text-emerald-400 shrink-0" />
                      ) : (
                        <ArrowDownRight className="w-4 h-4 text-rose-400 shrink-0" />
                      )}
                      <span>
                        {isAr
                          ? 'مؤشر تغير الرصيد اللحظي (المحفظة التجريبية)'
                          : 'Real-Time Paper Balance Change'}
                      </span>
                    </div>

                    <div className="flex items-center gap-2 font-mono text-xs tabular-nums">
                      <span className="text-slate-400">
                        ${stats.startingBalanceUsd.toFixed(2)} → ${stats.totalEquityUsd.toFixed(2)}
                      </span>
                      <span aria-hidden="true" className="text-slate-600">·</span>
                      <span
                        className={`font-bold ${
                          isCumulativePositive ? 'text-emerald-400' : 'text-rose-400'
                        }`}
                      >
                        {isCumulativePositive ? '+' : '−'}${Math.abs(cumulativeDeltaUsd).toFixed(2)} (
                        {cumulativeDeltaPct >= 0 ? '+' : ''}
                        {cumulativeDeltaPct.toFixed(2)}%)
                      </span>
                    </div>
                  </div>

                  {!latestSettled ? (
                    <div className="text-xs text-slate-400 py-1">
                      {isAr
                        ? 'الرصيد الابتدائي جاهز — سيظهر تغير الرصيد الفوري وأثر كل عملية ربح أو خسارة هنا فور إغلاق أول صفقة.'
                        : 'Starting balance ready — real-time balance delta and trade-by-trade impact will appear upon first closed trade.'}
                    </div>
                  ) : (
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-1 border-t border-[#142033]">
                      <div className="space-y-1 min-w-0">
                        <div className="flex flex-wrap items-center gap-2 text-xs">
                          <span
                            className={`inline-flex items-center gap-1 font-bold ${
                              latestWin ? 'text-emerald-400' : 'text-rose-400'
                            }`}
                          >
                            {latestWin ? (
                              <ArrowUpRight className="w-3.5 h-3.5" />
                            ) : (
                              <ArrowDownRight className="w-3.5 h-3.5" />
                            )}
                            {latestWin
                              ? isAr
                                ? 'عملية رابحة'
                                : 'Winning Trade'
                              : isAr
                                ? 'عملية خاسرة'
                                : 'Losing Trade'}
                          </span>
                          <span aria-hidden="true" className="text-slate-600">·</span>
                          <span className="font-mono font-bold text-white">{latestSettled.symbol}</span>
                          <span aria-hidden="true" className="text-slate-600">·</span>
                          <span
                            className={`font-mono font-bold tabular-nums ${
                              latestWin ? 'text-emerald-400' : 'text-rose-400'
                            }`}
                          >
                            {latestNet >= 0 ? '+' : '−'}${Math.abs(latestNet).toFixed(2)} (
                            {latestSettled.netPnlPct >= 0 ? '+' : ''}
                            {latestSettled.netPnlPct.toFixed(2)}%)
                          </span>
                        </div>
                        <div className="font-mono text-[11px] tabular-nums text-slate-400">
                          {isAr ? 'الرصيد المتاح:' : 'Cash transition:'} $
                          {balBeforeLatest.toFixed(2)} →{' '}
                          <span className="text-slate-200 font-semibold">
                            ${stats.cashBalanceUsd.toFixed(2)}
                          </span>
                        </div>
                      </div>

                      {/* Trade-by-trade visual step meter (last 10 settled trades) */}
                      <div
                        className="flex items-end gap-1 h-8 shrink-0"
                        title={
                          isAr
                            ? 'تدرج أثر آخر 10 صفقات مغلقة على الرصيد'
                            : 'Last 10 closed trades balance impact'
                        }
                      >
                        {recentTrades.map((trade) => {
                          const win = trade.netPnlUsd > 0;
                          const heightPct = Math.max(
                            22,
                            Math.round((Math.abs(trade.netPnlUsd) / maxAbsDelta) * 100)
                          );
                          return (
                            <div
                              key={trade.id}
                              title={`${trade.symbol}: ${trade.netPnlUsd >= 0 ? '+' : '−'}$${Math.abs(trade.netPnlUsd).toFixed(2)}`}
                              className="w-2.5 h-full flex items-end"
                            >
                              <div
                                style={{ height: `${heightPct}%` }}
                                className={`w-full rounded-xs transition-all duration-200 ${
                                  win ? 'bg-emerald-400' : 'bg-rose-400'
                                }`}
                              />
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </div>
              );
            })()}

            <CompactEquitySparkline
              history={portfolio.equityHistory}
              startingBalanceUsd={stats.startingBalanceUsd}
              currentEquityUsd={stats.totalEquityUsd}
              isAr={isAr}
            />
          </div>
        </div>

        {/* Quantitative Strategy Validation & Breakdown */}
        <div className="border-t border-[#182436] pt-6 space-y-5">
          {(() => {
            const vp = stats.validationProgress ?? {
              closedTradesCount: stats.closedTradesCount,
              targetTradesCount: 200,
              winRatePct: stats.winRatePct,
              targetWinRatePct: 60,
              profitFactor: stats.profitFactor,
              targetProfitFactor: 1.5,
              sampleReady: stats.closedTradesCount >= 200,
              winRateTargetMet: stats.winRatePct >= 60,
              profitFactorTargetMet: stats.profitFactor > 1.5,
            };
            const sampleProgressPct = Math.min(
              100,
              Math.round((vp.closedTradesCount / vp.targetTradesCount) * 100)
            );
            const allMet = vp.sampleReady && vp.winRateTargetMet && vp.profitFactorTargetMet;
            const breakdown = stats.strategyBreakdown ?? [];

            return (
              <>
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h3 className="text-sm font-bold text-white">
                      {isAr
                        ? 'تقييم جودة الاستراتيجيات واعتماد الربحية (بعد الرسوم)'
                        : 'Quantitative Strategy Validation & Per-Strategy Breakdown'}
                    </h3>
                    <p className="text-xs text-slate-400 mt-0.5">
                      {isAr
                        ? 'المعيار المستهدف: 200+ صفقة · نسبة نجاح ≥ 60% · معامل ربح > 1.5'
                        : 'Target benchmark: 200+ trades · Win Rate ≥ 60% · Profit Factor > 1.5'}
                    </p>
                  </div>
                  <span
                    className={`font-mono text-xs font-semibold ${
                      allMet ? 'text-emerald-400' : 'text-amber-300'
                    }`}
                  >
                    {allMet
                      ? isAr
                        ? '✓ مستوفية للمعيار الكمي'
                        : '✓ Quantitatively Validated'
                      : isAr
                        ? `قيد الاختبار · متبقي ${Math.max(0, vp.targetTradesCount - vp.closedTradesCount)} صفقة`
                        : `Testing · ${Math.max(0, vp.targetTradesCount - vp.closedTradesCount)} trades left`}
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div className="rounded-xl border border-[#182436] bg-[#070D17] p-3.5 space-y-2">
                    <div className="flex items-center justify-between text-[11px] text-slate-400">
                      <span>{isAr ? 'حجم العينة (الهدف 200)' : 'Sample Size (200 Target)'}</span>
                      <span
                        className={`font-mono font-semibold ${
                          vp.sampleReady ? 'text-emerald-400' : 'text-sky-300'
                        }`}
                      >
                        {sampleProgressPct}%
                      </span>
                    </div>
                    <div className="font-mono text-lg font-bold tabular-nums text-white">
                      {vp.closedTradesCount} / {vp.targetTradesCount}
                    </div>
                    <div className="h-1.5 w-full bg-[#131F31] rounded overflow-hidden">
                      <div
                        className={`h-full transition-all ${
                          vp.sampleReady ? 'bg-emerald-400' : 'bg-sky-400'
                        }`}
                        style={{ width: `${sampleProgressPct}%` }}
                      />
                    </div>
                  </div>

                  <div className="rounded-xl border border-[#182436] bg-[#070D17] p-3.5 space-y-1.5">
                    <div className="flex items-center justify-between text-[11px] text-slate-400">
                      <span>{isAr ? 'نسبة النجاح الصافية' : 'Net Win Rate'}</span>
                      <span className="font-mono text-slate-400">
                        {isAr ? 'الهدف ≥ 60%' : 'Target ≥ 60%'}
                      </span>
                    </div>
                    <div
                      className={`font-mono text-lg font-bold tabular-nums ${
                        vp.winRateTargetMet ? 'text-emerald-400' : 'text-amber-300'
                      }`}
                    >
                      {vp.winRatePct.toFixed(1)}%
                    </div>
                    <div className="text-[11px] text-slate-400">
                      {vp.closedTradesCount === 0
                        ? isAr
                          ? 'في انتظار إغلاق الصفقات'
                          : 'Awaiting closed trades'
                        : vp.winRateTargetMet
                          ? isAr
                            ? '✓ أعلى من الحد الأدنى 60%'
                            : '✓ Above 60% minimum'
                          : isAr
                            ? 'تحت المستهدف 60% حالياً'
                            : 'Below 60% target'}
                    </div>
                  </div>

                  <div className="rounded-xl border border-[#182436] bg-[#070D17] p-3.5 space-y-1.5">
                    <div className="flex items-center justify-between text-[11px] text-slate-400">
                      <span>{isAr ? 'معامل الربح (Profit Factor)' : 'Net Profit Factor'}</span>
                      <span className="font-mono text-slate-400">
                        {isAr ? 'الهدف > 1.50' : 'Target > 1.50'}
                      </span>
                    </div>
                    <div
                      className={`font-mono text-lg font-bold tabular-nums ${
                        vp.profitFactorTargetMet ? 'text-emerald-400' : 'text-amber-300'
                      }`}
                    >
                      {vp.profitFactor >= 99 ? '∞' : vp.profitFactor.toFixed(2)}
                    </div>
                    <div className="text-[11px] text-slate-400">
                      {vp.closedTradesCount === 0
                        ? isAr
                          ? 'مقاس بعد خصم الرسوم'
                          : 'Measured net of Spot fees'
                        : vp.profitFactorTargetMet
                          ? isAr
                            ? '✓ يتجاوز معامل الربح 1.5'
                            : '✓ Exceeds 1.50 threshold'
                          : isAr
                            ? 'يحتاج تجاوز 1.50 بعد الرسوم'
                            : 'Needs > 1.50 net of fees'}
                    </div>
                  </div>
                </div>

                {breakdown.length === 0 ? (
                  <div className="rounded-xl border border-dashed border-[#1E2D47] bg-[#070D17] px-4 py-5 text-center text-xs text-slate-400">
                    {isAr
                      ? 'سيتم تفصيل أداء كل استراتيجية منفردة فور إغلاق أول صفقة.'
                      : 'Per-strategy performance metrics will appear after the first closed trade.'}
                  </div>
                ) : (
                  <div className="rounded-xl border border-[#182436] bg-[#070D17] overflow-x-auto">
                    <table className="w-full text-xs text-start">
                      <thead className="border-b border-[#182436] text-[11px] text-slate-400">
                        <tr>
                          <th className="py-2.5 px-3 font-medium text-start">
                            {isAr ? 'الاستراتيجية' : 'Strategy'}
                          </th>
                          <th className="py-2.5 px-3 font-medium text-start">
                            {isAr ? 'الصفقات' : 'Trades'}
                          </th>
                          <th className="py-2.5 px-3 font-medium text-start">
                            {isAr ? 'ربح / خسارة' : 'W / L'}
                          </th>
                          <th className="py-2.5 px-3 font-medium text-start">
                            {isAr ? 'نسبة النجاح' : 'Win Rate'}
                          </th>
                          <th className="py-2.5 px-3 font-medium text-start">PF</th>
                          <th className="py-2.5 px-3 font-medium text-start">
                            {isAr ? 'الصافي بعد الرسوم' : 'Net PnL'}
                          </th>
                          <th className="py-2.5 px-3 font-medium text-start">
                            {isAr ? 'الرسوم' : 'Fees'}
                          </th>
                          <th className="py-2.5 px-3 font-medium text-start">
                            {isAr ? 'الحالة' : 'Benchmark'}
                          </th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#142033] font-mono tabular-nums">
                        {breakdown.map((row) => (
                          <tr key={row.strategyKey} className="hover:bg-[#0B1424]">
                            <td className="py-2.5 px-3 font-sans font-semibold text-white">
                              {isAr ? row.labelAr : row.labelEn}
                            </td>
                            <td className="py-2.5 px-3 text-slate-200">{row.tradesCount}</td>
                            <td className="py-2.5 px-3 text-slate-300">
                              <span className="text-emerald-400">{row.winsCount}</span>
                              <span className="text-slate-600"> / </span>
                              <span className="text-rose-400">{row.lossesCount}</span>
                            </td>
                            <td
                              className={`py-2.5 px-3 font-semibold ${
                                row.winRatePct >= 60 ? 'text-emerald-400' : 'text-amber-300'
                              }`}
                            >
                              {row.winRatePct.toFixed(1)}%
                            </td>
                            <td
                              className={`py-2.5 px-3 font-semibold ${
                                row.profitFactor > 1.5 ? 'text-emerald-400' : 'text-amber-300'
                              }`}
                            >
                              {row.profitFactor >= 99 ? '∞' : row.profitFactor.toFixed(2)}
                            </td>
                            <td
                              className={`py-2.5 px-3 font-bold ${
                                row.netPnlUsd >= 0 ? 'text-emerald-400' : 'text-rose-400'
                              }`}
                            >
                              {row.netPnlUsd >= 0 ? '+' : '−'}${Math.abs(row.netPnlUsd).toFixed(2)}
                            </td>
                            <td className="py-2.5 px-3 text-amber-300">
                              ${row.totalFeesUsd.toFixed(2)}
                            </td>
                            <td className="py-2.5 px-3 font-sans">
                              <span
                                className={`text-xs font-medium ${
                                  row.meetsTargets ? 'text-emerald-400' : 'text-slate-400'
                                }`}
                              >
                                {row.meetsTargets
                                  ? isAr
                                    ? 'مستوفٍ'
                                    : 'Pass'
                                  : isAr
                                    ? 'قيد التطوير'
                                    : 'Watching'}
                              </span>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </>
            );
          })()}
        </div>
      </section>

      {/* 6. Recent Closed Results & Optional Backtest Lab Drawer */}
      <section className="rounded-xl border border-[#1E293B] bg-[#0B1220] overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-3 px-6 py-4 border-b border-[#182436]">
          <div className="flex flex-wrap items-center gap-3">
            <div className="flex items-center gap-2">
              <BarChart3 className="w-4 h-4 text-emerald-400 shrink-0" />
              <h3 className="text-sm font-bold text-white">
                {isAr
                  ? `سجل الصفقات المغلقة (${filteredClosedPositions.length})`
                  : `Closed Spot Trades (${filteredClosedPositions.length})`}
              </h3>
            </div>

            <div className="flex items-center gap-1 p-1 rounded-lg border border-[#162235] bg-[#070D17]">
              {([
                { id: 'all', ar: 'الكل', en: 'All' },
                { id: 'live', ar: 'حقيقية Live', en: 'Live Spot' },
                { id: 'scalping', ar: 'سكالبينغ', en: 'Scalping' },
                { id: 'paper', ar: 'افتراضية Paper', en: 'Paper' },
              ] as const).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setHistoryFilter(tab.id)}
                  className={`px-2.5 py-1 rounded-md text-[11px] font-medium transition-colors whitespace-nowrap ${
                    historyFilter === tab.id
                      ? 'bg-[#162238] text-white border border-[#2B4063]'
                      : 'text-slate-400 hover:text-slate-200 border border-transparent'
                  }`}
                >
                  {isAr ? tab.ar : tab.en}
                </button>
              ))}
            </div>
          </div>

          <div className="flex items-center gap-2.5">
            {filteredClosedPositions.length > 5 && (
              <button
                type="button"
                onClick={() => setShowAllHistory((v) => !v)}
                className="px-3 py-1.5 rounded-md border border-[#24344D] text-xs font-medium text-slate-300 hover:text-white whitespace-nowrap"
              >
                {showAllHistory
                  ? isAr
                    ? 'عرض الأحدث فقط'
                    : 'Show Latest 5'
                  : isAr
                    ? `عرض الكل (${filteredClosedPositions.length})`
                    : `Show All (${filteredClosedPositions.length})`}
              </button>
            )}
            <button
              type="button"
              onClick={() => setShowLabDrawer((v) => !v)}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md border text-xs font-medium transition-colors whitespace-nowrap ${
                showLabDrawer
                  ? 'border-sky-400/50 bg-sky-500/10 text-sky-300'
                  : 'border-[#24344D] text-slate-300 hover:text-white'
              }`}
            >
              <FlaskConical className="w-3.5 h-3.5" />
              <span>{isAr ? 'اختبار تاريخي' : 'Backtest Lab'}</span>
            </button>
          </div>
        </div>

        {showLabDrawer && (
          <div className="p-6 border-b border-[#182436] bg-[#070D17] space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-[1fr_140px_auto] gap-3">
              <label className="space-y-1 text-xs text-slate-400">
                <span>{isAr ? 'العملة (Spot)' : 'Pair (Spot)'}</span>
                <input
                  value={labSymbol}
                  onChange={(e) => setLabSymbol(e.target.value.toUpperCase())}
                  maxLength={20}
                  className="w-full rounded-lg border border-[#24344D] bg-[#0B1220] px-3 py-2 font-mono text-sm text-white outline-none focus:border-emerald-400"
                  placeholder="BTCUSDT"
                />
              </label>
              <label className="space-y-1 text-xs text-slate-400">
                <span>{isAr ? 'الإطار الزمني' : 'Timeframe'}</span>
                <select
                  value={labTimeframe}
                  onChange={(e) => setLabTimeframe(e.target.value)}
                  className="w-full rounded-lg border border-[#24344D] bg-[#0B1220] px-3 py-2 text-sm text-white"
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
                  {labLoading
                    ? isAr
                      ? 'جارٍ الاختبار...'
                      : 'Running...'
                    : isAr
                      ? 'تشغيل الاختبار'
                      : 'Run Test'}
                </button>
              </div>
            </div>

            {labError && (
              <p role="alert" className="text-xs text-rose-300">
                {labError}
              </p>
            )}

            {labResult && (
              <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
                {labResult.runs
                  .filter((run: any) => labTimeframe === 'all' || run.timeframe === labTimeframe)
                  .map((run: any) => {
                    const netProfit = Number(
                      run.summary.netProfitPct ?? run.summary.avgNetMovePct ?? 0
                    );
                    return (
                      <div
                        key={run.id}
                        className="rounded-lg border border-[#182436] bg-[#0B1220] p-3.5 space-y-2"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <div className="text-xs font-bold text-white">
                            {run.labelAr} · <span className="font-mono text-sky-300">{run.timeframe}</span>
                          </div>
                          <div
                            className={`font-mono text-sm font-bold tabular-nums ${
                              netProfit >= 0 ? 'text-emerald-400' : 'text-rose-400'
                            }`}
                          >
                            {netProfit >= 0 ? '+' : ''}
                            {netProfit.toFixed(2)}%
                          </div>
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

            {labResult?.warningAr && (
              <div className="flex items-start gap-2 text-[11px] text-amber-200">
                <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{labResult.warningAr}</span>
              </div>
            )}
          </div>
        )}

        {visibleClosed.length === 0 ? (
          <div className="px-6 py-8 text-center text-xs text-slate-400">
            {isAr
              ? 'لا توجد صفقات منتهية ضمن هذا التصنيف بعد.'
              : 'No closed Spot trades in this filter yet.'}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[760px] text-xs">
              <thead>
                <tr className="border-b border-[#182436] bg-[#08101C] text-slate-400">
                  <th className="py-3 px-5 text-start font-medium">{isAr ? 'العملة' : 'Pair'}</th>
                  <th className="py-3 px-3 text-start font-medium">{isAr ? 'النتيجة' : 'Outcome'}</th>
                  <th className="py-3 px-3 text-end font-medium">{isAr ? 'الدخول / الخروج' : 'Entry / Exit'}</th>
                  <th className="py-3 px-3 text-end font-medium">{isAr ? 'العائد %' : 'Return %'}</th>
                  <th className="py-3 px-3 text-end font-medium">{isAr ? 'الربح / الخسارة $' : 'Net PnL $'}</th>
                  <th className="py-3 px-5 text-end font-medium">{isAr ? 'الوقت' : 'Closed'}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#142033]">
                {visibleClosed.map((pos) => {
                  const win = pos.netPnlUsd > 0;
                  const st = getStatusLabel(pos.status, isAr);
                  return (
                    <tr key={pos.id} className="hover:bg-[#0E1829] transition-colors">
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
      </section>

      {/* Intelligent Rotation Logs (Requirement 8) */}
      <section className="rounded-xl border border-[#1E293B] bg-[#0B1220] overflow-hidden space-y-0">
        <div className="p-5 border-b border-[#182436] flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <RefreshCw className="w-4 h-4 text-emerald-400" />
            <h3 className="text-sm font-bold text-white">
              {isAr
                ? `سجل التدوير الذكي للعملات (${portfolio.rotationLogs?.length || 0})`
                : `Intelligent Rotation Logs (${portfolio.rotationLogs?.length || 0})`}
            </h3>
          </div>
          <span className="text-[11px] text-slate-400">
            {isAr
              ? 'مراقبة التبديل الآلي بين مرشحي مركز اكتشاف الفرص الذكية عند تحقق هدف الربح'
              : 'Audit of automated candidate switches upon target harvest (Opportunity Intelligence)'}
          </span>
        </div>

        {(!portfolio.rotationLogs || portfolio.rotationLogs.length === 0) ? (
          <div className="px-6 py-8 text-center text-xs text-slate-400">
            {isAr
              ? 'لا توجد سجلات تدوير ذكي مسجلة بعد. عند تفعيل «التدوير الذكي» وتحقيق أي صفقة لهدف الربح، ستظهر تفاصيل التحقق من المرشح الجديد هنا.'
              : 'No intelligent rotation logs recorded yet. Enable "Intelligent Rotation" to automatically audit and rotate targets upon profit.'}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[760px] text-xs">
              <thead>
                <tr className="border-b border-[#182436] bg-[#08101C] text-slate-400">
                  <th className="py-3 px-5 text-start font-medium">{isAr ? 'العملة السابقة' : 'Previous Asset'}</th>
                  <th className="py-3 px-3 text-start font-medium">{isAr ? 'الحالة والوجهة' : 'Status & Target'}</th>
                  <th className="py-3 px-3 text-end font-medium">{isAr ? 'هدف الربح المحقق' : 'Profit Target'}</th>
                  <th className="py-3 px-3 text-end font-medium">{isAr ? 'تقييم المرشح' : 'Candidate Score'}</th>
                  <th className="py-3 px-4 text-start font-medium">{isAr ? 'سبب الاختيار / الشروط' : 'Selection Reason'}</th>
                  <th className="py-3 px-5 text-end font-medium">{isAr ? 'الوقت' : 'Timestamp'}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#142033]">
                {portfolio.rotationLogs.map((log) => {
                  const rotated = log.status === 'rotated';
                  return (
                    <tr key={log.id} className="hover:bg-[#0E1829] transition-colors">
                      <td className="py-3 px-5 font-mono font-bold text-white">
                        {log.previousAsset}
                      </td>
                      <td className="py-3 px-3">
                        {rotated && log.newAsset ? (
                          <span className="inline-flex items-center gap-1 font-mono font-bold text-emerald-400">
                            → {log.newAsset}
                          </span>
                        ) : (
                          <span className="text-amber-300 font-medium">
                            {isAr ? 'انتظار كاش (لا يوجد مرشح مستوفٍ)' : 'Remain in Cash (No candidate)'}
                          </span>
                        )}
                      </td>
                      <td className="py-3 px-3 text-end font-mono tabular-nums text-slate-200">
                        +{log.profitTargetPct}%
                        {log.realizedPnlUsd !== undefined && (
                          <span className="ms-1.5 text-emerald-400 font-semibold">
                            (+${log.realizedPnlUsd.toFixed(2)})
                          </span>
                        )}
                      </td>
                      <td className="py-3 px-3 text-end font-mono tabular-nums font-bold text-sky-400">
                        {log.candidateScore !== null ? `${log.candidateScore}/100` : '—'}
                      </td>
                      <td className="py-3 px-4 text-slate-300 max-w-xs truncate text-[11px]" title={log.selectionReason}>
                        {log.selectionReason}
                      </td>
                      <td className="py-3 px-5 text-end font-mono text-[11px] tabular-nums text-slate-500">
                        {formatDateTime(log.timestamp, lang)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
};
