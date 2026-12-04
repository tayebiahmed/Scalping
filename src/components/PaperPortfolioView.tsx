import {
  ArrowUpRight,
  BarChart3,
  CheckCircle2,
  FlaskConical,
  LineChart,
  Play,
  Radar,
  RefreshCw,
  RotateCcw,
  ShieldAlert,
  SlidersHorizontal,
  Square,
  Wallet,
  XCircle,
} from 'lucide-react';
import React, { useMemo, useState } from 'react';
import { isPaperPositionOpen } from '../engine/paperTrading.ts';
import { safeFetchJson } from '../engine/binanceClient.ts';
import {
  extractTopStrategyOpportunities,
  selectSingleStrongestSpotOpportunity,
} from '../engine/scalpingAuto.ts';
import type {
  Language,
  PaperAutoStrategyMode,
  PaperExecutionMode,
  PaperPortfolioConfig,
  PaperPortfolioState,
  PaperPortfolioStats,
  PaperPositionStatus,
  PaperStrategyOpportunity,
  Timeframe,
  UnifiedScanResult,
} from '../engine/types.ts';
import { formatDateTime, formatPrice } from '../utils/format.ts';

export interface BinanceSpotStatus {
  configured: boolean;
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
  dailyLossTriggered?: boolean;
  insufficientFunds?: boolean;
  availableUsdt?: number;
  requiredUsdt?: number;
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
  topOpportunities?: PaperStrategyOpportunity[];
}

interface PaperPortfolioViewProps {
  portfolio: PaperPortfolioState;
  stats: PaperPortfolioStats;
  autoTradingStatus?: PaperAutoTradingStatus | null;
  binanceSpotStatus?: BinanceSpotStatus | null;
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
      return { label: isAr ? 'تعادل' : 'Breakeven', cls: 'text-amber-300' };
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

/**
 * Centerpiece Circular Profit, Loss & Win-Rate Gauge Card Visual
 */
const CircularProfitLossRing: React.FC<{
  totalPnlPct: number;
  totalPnlUsd: number;
  winRatePct: number;
  wins: number;
  losses: number;
  isAr: boolean;
}> = ({ totalPnlPct, totalPnlUsd, winRatePct, wins, losses, isAr }) => {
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
      <div className="relative w-56 h-56 shrink-0">
        <svg viewBox="0 0 212 212" className="w-full h-full -rotate-90" role="img" aria-label={isAr ? 'دائرة الأرباح والخسائر' : 'Profit and loss ring'}>
          {/* Outer Win / Loss Ratio Track */}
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

          {/* Inner Net Return % Track */}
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

      {/* Clean unboxed legend below ring */}
      <div className="flex flex-wrap items-center justify-center gap-3 text-xs font-mono tabular-nums">
        <span className="text-emerald-400">
          {isAr ? 'رابحة' : 'Wins'}: {wins}
        </span>
        <span className="text-slate-600" aria-hidden="true">·</span>
        <span className="text-rose-400">
          {isAr ? 'خاسرة' : 'Losses'}: {losses}
        </span>
        <span className="text-slate-600" aria-hidden="true">·</span>
        <span className="text-slate-300">Spot Only</span>
      </div>
    </div>
  );
};

/**
 * Compact Equity Sparkline embedded inside the Hero Portfolio Summary Card
 */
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
  const [openingSymbol, setOpeningSymbol] = useState<string | null>(null);
  const [actionMsg, setActionMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [scanningNow, setScanningNow] = useState(false);
  const [refreshingBinance, setRefreshingBinance] = useState(false);
  const [showSettingsDrawer, setShowSettingsDrawer] = useState(false);
  const [showAllHistory, setShowAllHistory] = useState(false);
  const [showLabDrawer, setShowLabDrawer] = useState(false);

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

  // Strategy Lab compact drawer state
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
        limit: 6,
      });
      if (extracted.length > 0) return extracted;
      const single = selectSingleStrongestSpotOpportunity(scanResults, {
        mode: currentMode,
        minScore: currentMinScore,
        feePct,
        openSymbols,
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
  ]);

  const strongestOpportunity = rankedOpportunities[0] ?? null;
  const runnerUpOpportunities = rankedOpportunities.slice(1, 5);

  const applyConfigUpdate = async (patch: Partial<PaperPortfolioConfig>) => {
    const res = await onUpdateConfig(patch);
    if (res && !res.ok && res.error) {
      setActionMsg({ ok: false, text: res.error });
    }
  };

  const handleClose = async (id: string) => {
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
          text:
            res.error ||
            (isAr ? 'تعذر فتح الصفقة' : 'Failed to open Spot trade'),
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
      setLabError(
        error instanceof Error ? error.message : 'تعذر تشغيل الاختبار'
      );
    } finally {
      setLabLoading(false);
    }
  };

  const visibleClosed = showAllHistory ? closedPositions.slice(0, 50) : closedPositions.slice(0, 5);

  return (
    <div dir={isAr ? 'rtl' : 'ltr'} className="space-y-6">
      {/* 1. Simplified Command Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="space-y-1 min-w-0">
          <div className="flex items-center gap-2.5">
            <Wallet className="w-5 h-5 text-[#F0B90B] shrink-0" />
            <h2 className="text-lg sm:text-xl font-bold text-white tracking-tight [text-wrap:balance]">
              {isAr
                ? 'محفظة التداول الفوري (Spot Only) · الصفقة الأقوى'
                : 'Spot Paper Portfolio · Single Best Trade Engine'}
            </h2>
          </div>
          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-400">
            <span className={isLiveMode ? 'text-amber-300 font-semibold' : ''}>
              {isLiveMode
                ? isAr
                  ? 'تنفيذ حقيقي Binance Spot · أوامر Market فورية'
                  : 'Live Binance Spot · Market Orders'
                : isAr
                  ? 'تداول فوري بدون رافعة مالية (محاكاة)'
                  : 'Spot Market Only (Paper Simulation)'}
            </span>
            <span aria-hidden="true">·</span>
            <span>{formatModeLabel(currentMode, isAr)}</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono tabular-nums">
              {isAr
                ? `حد التقييم ${currentMinScore}+ · حد أقصى ${portfolio.config.maxOpenPositions} صفقة`
                : `Min ${currentMinScore}+ · Max ${portfolio.config.maxOpenPositions} open`}
            </span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          {onTriggerScan && (
            <button
              type="button"
              onClick={handleScanNow}
              disabled={scanningNow}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-[#24344D] bg-[#0B1220] hover:border-sky-400/50 text-xs font-semibold text-slate-200 transition-colors whitespace-nowrap shrink-0 disabled:opacity-60"
            >
              <RefreshCw className={`w-3.5 h-3.5 text-sky-400 ${scanningNow ? 'animate-spin' : ''}`} />
              <span>
                {scanningNow
                  ? isAr
                    ? 'جارٍ الفحص...'
                    : 'Scanning...'
                  : isAr
                    ? 'فحص الآن'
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
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-[#24344D] bg-[#0B1220] hover:border-slate-500 text-xs font-semibold text-slate-200 transition-colors whitespace-nowrap shrink-0"
          >
            <SlidersHorizontal className="w-3.5 h-3.5 text-slate-300" />
            <span>{isAr ? 'الإعدادات' : 'Settings'}</span>
          </button>

          <button
            type="button"
            onClick={() =>
              void applyConfigUpdate({
                autoTradingEnabled: !(portfolio.config.autoTradingEnabled ?? false),
              })
            }
            aria-pressed={portfolio.config.autoTradingEnabled ?? false}
            className={`inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-bold transition-colors whitespace-nowrap shrink-0 ${
              portfolio.config.autoTradingEnabled
                ? 'bg-rose-500/15 border border-rose-400/50 text-rose-200 hover:bg-rose-500/25'
                : 'bg-[#10B981] text-[#04140E] hover:bg-[#0ea271]'
            }`}
          >
            {portfolio.config.autoTradingEnabled ? (
              <>
                <Square className="w-3.5 h-3.5 fill-current" />
                <span>{isAr ? 'إيقاف التداول الآلي' : 'Stop Auto-Trade'}</span>
              </>
            ) : (
              <>
                <Play className="w-3.5 h-3.5 fill-current" />
                <span>{isAr ? 'تشغيل التداول الآلي' : 'Start Auto-Trade'}</span>
              </>
            )}
          </button>
        </div>
      </div>

      {/* Collapsible Clean Settings Bar */}
      {showSettingsDrawer && (
        <section className="rounded-xl border border-[#1E293B] bg-[#0B1220] p-5 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#182436] pb-3">
            <div className="text-xs font-semibold text-white">
              {isAr
                ? 'إعدادات محفظة التداول الفوري (Spot Only) والربط الآمن مع Binance'
                : 'Spot Portfolio Parameters & Secure Binance Execution Settings'}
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

          {/* Execution Mode & Server-Side Secrets Connection Status (Zero API Key Inputs in Browser) */}
          <div className="rounded-xl border border-[#182436] bg-[#070D17] p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="space-y-1">
                <div className="text-xs font-semibold text-white">
                  {isAr ? 'وضع التنفيذ (Execution Mode)' : 'Order Execution Mode'}
                </div>
                <p className="text-[11px] text-slate-400">
                  {isAr
                    ? 'الشراء والبيع الحقيقي يتم بأوامر Spot Market فورية لحماية السيولة ومنع تعليق الأوامر.'
                    : 'Live execution uses Spot MARKET orders exclusively (Quote Order BUY / Step-Size SELL).'}
                </p>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => void applyConfigUpdate({ executionMode: 'paper' })}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors ${
                    !isLiveMode
                      ? 'border-emerald-500/60 bg-emerald-500/15 text-emerald-300'
                      : 'border-[#1E293B] bg-[#0B1220] text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {isAr ? 'تداول افتراضي (Paper)' : 'Paper Simulation'}
                </button>
                <button
                  type="button"
                  onClick={() => void applyConfigUpdate({ executionMode: 'live_binance' })}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors ${
                    isLiveMode
                      ? 'border-amber-400/70 bg-amber-500/15 text-amber-300'
                      : 'border-[#1E293B] bg-[#0B1220] text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {isAr ? 'حقيقي Binance Spot (Market)' : 'Live Binance Spot (Market)'}
                </button>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-[#142033] text-xs">
              {binanceSpotStatus?.configured ? (
                <div className="flex flex-wrap items-center gap-3">
                  <span
                    className={`font-semibold ${
                      binanceSpotStatus.canTrade && !binanceSpotStatus.error
                        ? 'text-emerald-400'
                        : 'text-amber-300'
                    }`}
                  >
                    {binanceSpotStatus.canTrade && !binanceSpotStatus.error
                      ? isAr
                        ? 'مرتبط بحساب Binance Spot'
                        : 'Binance Spot Connected'
                      : binanceSpotStatus.error || (isAr ? 'يتطلب التحقق من الصلاحيات' : 'Check Permissions')}
                  </span>
                  <span className="font-mono text-slate-400">
                    Key: {binanceSpotStatus.maskedKey}
                  </span>
                  <span className="font-mono text-sky-300">
                    {binanceSpotStatus.testnet ? 'Testnet' : 'Mainnet'}
                  </span>
                  {binanceSpotStatus.usdtFreeBalance !== null && (
                    <span className="font-mono font-bold text-white tabular-nums">
                      USDT Free: ${binanceSpotStatus.usdtFreeBalance.toFixed(2)}
                    </span>
                  )}
                </div>
              ) : (
                <div className="flex items-start gap-2 text-amber-200">
                  <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5 text-amber-400" />
                  <span>
                    {isAr
                      ? 'لحماية أموالك، أضف مفاتيح BINANCE_API_KEY و BINANCE_API_SECRET في إعدادات أسرار الخادم (Settings -> Secrets) بصلاحية Spot Trading فقط ودون صلاحية سحب.'
                      : 'For security, configure BINANCE_API_KEY & BINANCE_API_SECRET in server Secrets (Settings -> Secrets) with Spot Trade enabled and withdrawals disabled.'}
                  </span>
                </div>
              )}

              {onRefreshBinanceStatus && (
                <button
                  type="button"
                  onClick={() => void handleRefreshBinance()}
                  disabled={refreshingBinance}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border border-[#24344D] bg-[#0B1220] text-[11px] font-medium text-slate-200 hover:border-sky-400/50 disabled:opacity-60 shrink-0"
                >
                  <RefreshCw className={`w-3 h-3 text-sky-400 ${refreshingBinance ? 'animate-spin' : ''}`} />
                  <span>{isAr ? 'فحص الاتصال والرصيد' : 'Check Balance'}</span>
                </button>
              )}
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 xl:grid-cols-9 gap-3">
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
                  {isAr ? 'الاستراتيجية الشاملة (Spot)' : 'Unified Spot Master'}
                </option>
                <option value="scalping_strict" className="bg-[#0B1220]">
                  {isAr ? 'سكالبينغ فائق الصرامة' : 'Strict Scalping'}
                </option>
                <option value="pre_explosion" className="bg-[#0B1220]">
                  {isAr ? 'رادار ما قبل الانفجار' : 'Pre-Explosion Focus'}
                </option>
                <option value="breakout_momentum" className="bg-[#0B1220]">
                  {isAr ? 'اختراق وزخم' : 'Breakout & Momentum'}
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

            <label className="rounded-lg bg-[#070D17] border border-[#182436] px-3 py-2 text-[11px] text-slate-400">
              <span>{isAr ? 'وقف الخسارة %' : 'Stop %'}</span>
              <input
                type="number"
                min={0.1}
                max={15}
                step={0.1}
                value={stopDraft}
                onChange={(e) => setStopDraft(Number(e.target.value))}
                onBlur={() =>
                  void applyConfigUpdate({
                    stopLossPct: Math.max(0.1, Math.min(15, stopDraft || 1.5)),
                  })
                }
                className="mt-1 w-full bg-transparent font-mono font-bold text-sm text-rose-400 outline-none"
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

      {/* 2. HERO: Beautiful Circular Profit & Loss Card */}
      <section className="rounded-2xl border border-[#1E293B] bg-[#0B1220] p-6 sm:p-8">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
          {/* Circular P&L & Win/Loss Gauge */}
          <div className="lg:col-span-5 flex justify-center lg:border-e lg:border-[#182436] lg:pe-6">
            <CircularProfitLossRing
              totalPnlPct={stats.totalPnlPct}
              totalPnlUsd={stats.totalPnlUsd}
              winRatePct={stats.winRatePct}
              wins={stats.winsCount}
              losses={stats.lossesCount}
              isAr={isAr}
            />
          </div>

          {/* Structured Portfolio Information & Equity Trend */}
          <div className="lg:col-span-7 space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#182436] pb-3">
              <div>
                <h3 className="text-base font-bold text-white">
                  {isAr ? 'ملخص نتائج المحفظة والمعلومات' : 'Portfolio Performance Summary'}
                </h3>
                <p className="text-xs text-slate-400 mt-0.5">
                  {portfolio.config.autoTradingEnabled
                    ? autoTradingStatus?.lastSkipReason ||
                      (isAr ? 'المراقب الآلي يبحث عن أقوى فرصة Spot' : 'Auto-engine monitoring Spot market')
                    : isAr
                      ? 'التداول الآلي في وضع الاستعداد'
                      : 'Auto-trading on standby'}
                </p>
                {!isLiveMode && autoTradingStatus?.insufficientFunds && (
                  <div
                    role="status"
                    aria-live="polite"
                    className="mt-2 inline-flex flex-wrap items-center gap-2 rounded-lg border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-xs font-semibold text-amber-200"
                  >
                    <ShieldAlert className="h-4 w-4 shrink-0" />
                    <span>
                      {isAr ? 'متوقف مؤقتاً — رصيد USDT الافتراضي غير كافٍ' : 'Paused — insufficient virtual USDT balance'}
                    </span>
                    <span className="font-mono tabular-nums text-amber-100/90">
                      {isAr ? 'المتاح' : 'Available'}: ${(autoTradingStatus.availableUsdt ?? stats.cashBalanceUsd).toFixed(2)}
                      {' · '}
                      {isAr ? 'المطلوب' : 'Required'}: ${(autoTradingStatus.requiredUsdt ?? 0).toFixed(2)}
                    </span>
                  </div>
                )}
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
                <div className="text-[11px] text-slate-400">
                  {isAr ? 'الرصيد المتاح (USDT)' : 'Available Cash'}
                </div>
                <div className="mt-1 font-mono text-lg font-bold tabular-nums text-slate-200">
                  ${stats.cashBalanceUsd.toFixed(2)}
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

            <CompactEquitySparkline
              history={portfolio.equityHistory}
              startingBalanceUsd={stats.startingBalanceUsd}
              currentEquityUsd={stats.totalEquityUsd}
              isAr={isAr}
            />
          </div>
        </div>

        {/* Benchmark Validation Tracker & Per-Strategy Performance Evaluation */}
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
                        ? 'معيار اعتماد الاستراتيجيات وتقييم كل استراتيجية منفردة (بعد الرسوم)'
                        : 'Quantitative Strategy Validation & Per-Strategy Breakdown'}
                    </h3>
                    <p className="text-xs text-slate-400 mt-0.5">
                      {isAr
                        ? 'المعيار المستهدف قبل الحكم على الربحية: 200+ صفقة افتراضية · نجاح ≥ 60% · Profit Factor > 1.5'
                        : 'Target before live sizing: 200+ closed virtual trades · Win Rate ≥ 60% · Profit Factor > 1.5'}
                    </p>
                  </div>
                  <span
                    className={`font-mono text-xs font-semibold px-2.5 py-1 rounded border ${
                      allMet
                        ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-300'
                        : 'border-amber-500/35 bg-amber-500/10 text-amber-300'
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

                {/* 3 Benchmark Gate Cards */}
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

                {/* Per-Strategy Breakdown Table */}
                {breakdown.length === 0 ? (
                  <div className="rounded-xl border border-dashed border-[#1E2D47] bg-[#070D17] px-4 py-5 text-center text-xs text-slate-400">
                    {isAr
                      ? 'سيتم تفصيل أداء كل استراتيجية منفردة (عدد الصفقات، نسبة النجاح الصافية، Profit Factor، صافي الربح بعد الرسوم) فور إغلاق أول صفقة.'
                      : 'Per-strategy performance metrics (trades, net win rate, profit factor, net PnL after fees) will appear after the first trade closes.'}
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
                                className={`inline-block px-2 py-0.5 rounded border text-[11px] font-medium ${
                                  row.meetsTargets
                                    ? 'border-emerald-500/35 bg-emerald-500/10 text-emerald-300'
                                    : 'border-[#24344D] bg-[#0B1220] text-slate-400'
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

      {/* 3. Active Spot Position(s) */}
      <section className="rounded-2xl border border-[#1E293B] bg-[#0B1220] p-6 space-y-4">
        <div className="flex items-center justify-between gap-2 border-b border-[#182436] pb-3">
          <div>
            <h3 className="text-base font-bold text-white">
              {isAr ? 'الصفقة النشطة حالياً (Spot)' : 'Active Spot Position'}
            </h3>
            <p className="text-xs text-slate-400 mt-0.5">
              {isAr
                ? 'تحديث مباشر للربح والخسارة ومراقبة الهدف ووقف الخسارة (بيع ماركت آلي عند الإغلاق)'
                : 'Real-time return % and target vs stop-loss tracking'}
            </p>
          </div>
          <span className="font-mono text-xs tabular-nums text-slate-400">
            {openPositions.length}/{portfolio.config.maxOpenPositions}
          </span>
        </div>

        {openPositions.length === 0 ? (
          <div className="rounded-xl border border-dashed border-[#1E2D47] bg-[#070D17] p-6 flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <LineChart className="w-5 h-5 text-slate-500 shrink-0" />
              <div>
                <div className="text-sm font-semibold text-slate-200">
                  {isAr ? 'لا توجد صفقة مفتوحة حالياً' : 'No Active Spot Trade'}
                </div>
                <p className="text-xs text-slate-400 mt-0.5">
                  {portfolio.config.autoTradingEnabled
                    ? isAr
                      ? 'المحرك يراقب التحليلات وسينفذ أقوى صفقة آلياً فور تحقق الشروط.'
                      : 'Auto-trader will enter automatically once the top setup qualifies.'
                    : isAr
                      ? 'فعّل التداول الآلي أو اختر الشراء من أقوى صفقة والصفقات الأقوى المجاورة لها أدناه.'
                      : 'Enable Auto-Trade or buy from the #1 and runner-up opportunities below.'}
                </p>
              </div>
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {openPositions.map((pos) => {
              const st = getStatusLabel(pos.status, isAr);
              const profitable = pos.netPnlUsd >= 0;
              const isReal = pos.executionMode === 'live_binance';
              const span = Math.max(pos.tp1 - pos.currentStopLoss, 1e-9);
              const progressPct = Math.max(
                0,
                Math.min(100, ((pos.currentPrice - pos.currentStopLoss) / span) * 100)
              );
              const entryMarkPct = Math.max(
                6,
                Math.min(94, ((pos.entryPrice - pos.currentStopLoss) / span) * 100)
              );

              return (
                <article
                  key={pos.id}
                  className="rounded-xl border border-[#182436] bg-[#070D17] p-4 space-y-4"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="space-y-1 min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <h4 className="font-mono text-lg font-bold text-white">{pos.symbol}</h4>
                        <span className="text-xs font-mono text-sky-300">· {pos.timeframe}</span>
                        <span className={`text-xs font-medium ${st.cls}`}>· {st.label}</span>
                        {isReal && (
                          <span className="text-[11px] font-semibold text-amber-300">
                            · {isAr ? 'حقيقي Market' : 'LIVE Market'}
                          </span>
                        )}
                      </div>
                      <div className="text-[11px] text-slate-400 truncate">
                        {pos.stageAtEntry}
                        {pos.binanceOrderId ? ` · #${pos.binanceOrderId}` : ''}
                        {' · '}
                        {formatDateTime(pos.openedAt, lang)}
                      </div>
                    </div>

                    <div className="text-end font-mono tabular-nums shrink-0">
                      <div
                        className={`text-2xl font-bold ${
                          profitable ? 'text-emerald-400' : 'text-rose-400'
                        }`}
                      >
                        {pos.netPnlPct >= 0 ? '+' : ''}
                        {pos.netPnlPct.toFixed(2)}%
                      </div>
                      <div className={`text-xs ${profitable ? 'text-emerald-300' : 'text-rose-300'}`}>
                        {pos.netPnlUsd >= 0 ? '+' : '−'}${Math.abs(pos.netPnlUsd).toFixed(2)}
                      </div>
                    </div>
                  </div>

                  <div className="grid grid-cols-4 gap-2 text-xs font-mono tabular-nums border-y border-[#142033] py-2.5">
                    <div>
                      <div className="text-[10px] text-slate-500">{isAr ? 'الدخول' : 'Entry'}</div>
                      <div className="text-white font-semibold mt-0.5">${formatPrice(pos.entryPrice)}</div>
                    </div>
                    <div>
                      <div className="text-[10px] text-slate-500">{isAr ? 'السعر الحي' : 'Spot'}</div>
                      <div className="text-sky-300 font-semibold mt-0.5">${formatPrice(pos.currentPrice)}</div>
                    </div>
                    <div>
                      <div className="text-[10px] text-slate-500">{isAr ? 'المبلغ' : 'Amount'}</div>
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
                      <span className="text-rose-300">SL ${formatPrice(pos.currentStopLoss)}</span>
                      <span className="text-emerald-300">
                        {isAr ? 'الهدف' : 'Target'} ${formatPrice(pos.tp1)}
                      </span>
                    </div>
                  </div>

                  <div className="flex items-center justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => onOpenChart(pos.symbol, pos.timeframe)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md border border-[#24344D] text-xs font-medium text-sky-300 hover:border-sky-400/50"
                    >
                      <LineChart className="w-3.5 h-3.5" />
                      <span>{isAr ? 'الشارت' : 'Chart'}</span>
                    </button>
                    <button
                      type="button"
                      disabled={busyId === pos.id}
                      onClick={() => handleClose(pos.id)}
                      className="px-3 py-1.5 rounded-md border border-rose-500/35 bg-rose-500/10 hover:bg-rose-500/20 text-xs font-semibold text-rose-300 disabled:opacity-50"
                    >
                      {busyId === pos.id
                        ? isAr
                          ? 'جارٍ الإغلاق...'
                          : 'Closing...'
                        : isReal
                          ? isAr
                            ? 'بيع ماركت فوري (إغلاق)'
                            : 'Market Sell Now'
                          : isAr
                            ? 'إغلاق الصفقة'
                            : 'Close Trade'}
                    </button>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>

      {/* 4. Side-by-Side: #1 Strongest Trade + Runner-Up Top Opportunities */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        {/* #1 Strongest Unified Spot Selection */}
        <section className="xl:col-span-7 rounded-2xl border border-[#1E293B] bg-[#0B1220] p-6 space-y-4">
          <div className="flex items-center justify-between gap-2 border-b border-[#182436] pb-3">
            <div className="flex items-center gap-2">
              <Radar className="w-4 h-4 text-emerald-400 shrink-0" />
              <div>
                <h3 className="text-base font-bold text-white">
                  {isAr ? '#1 أقوى صفقة مختارة الآن' : '#1 Unified Spot Selection'}
                </h3>
                <p className="text-xs text-slate-400 mt-0.5">
                  {isAr
                    ? 'الصفقة الأعلى تقييماً عبر كل التحليلات — شراء ماركت فوري Spot Only'
                    : 'Highest-conviction Spot pair synthesized from all indicators'}
                </p>
              </div>
            </div>
            {strongestOpportunity && (
              <div className="text-end font-mono tabular-nums">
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
            <div className="rounded-xl border border-dashed border-[#1E2D47] bg-[#070D17] p-8 text-center space-y-2.5">
              <Radar className="w-6 h-6 text-slate-500 mx-auto" />
              <div className="text-sm font-semibold text-slate-200">
                {isAr ? 'لا توجد فرصة Spot مطابقة لكل الشروط حالياً' : 'No Qualified Spot Setup Right Now'}
              </div>
              <p className="text-xs text-slate-400 max-w-sm mx-auto">
                {isAr
                  ? 'المستكشف ينتظر تطابق الموثوقية والسيولة وضغط الشراء قبل اختيار الصفقة الأقوى.'
                  : 'Waiting for reliability, Spot liquidity, and buyer flow alignment.'}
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
              {/* Top Verdict Summary */}
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#182436] bg-[#070D17] p-4">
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
                    {isAr ? 'صافي بعد الرسوم:' : 'Net Target:'} +
                    {(
                      strongestOpportunity.netExpectedTp1Pct ??
                      strongestOpportunity.expectedTp1Pct - ((portfolio.config.feePct ?? 0.1) * 2 + 0.1)
                    ).toFixed(1)}
                    % ({isAr ? 'إجمالي' : 'Gross'} +{strongestOpportunity.expectedTp1Pct.toFixed(1)}%) · R:R 1:
                    {strongestOpportunity.riskRewardRatio.toFixed(1)}
                  </div>
                </div>
              </div>

              {/* 6-Pillar Analysis Grid */}
              {strongestOpportunity.pillars && strongestOpportunity.pillars.length > 0 && (
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                  {strongestOpportunity.pillars.map((pillar) => (
                    <div
                      key={pillar.key}
                      className="rounded-lg border border-[#182436] bg-[#070D17] px-3 py-2.5 flex items-start gap-2"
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

              {/* Action Bar */}
              <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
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
                  {onOpenOpportunity && strongestOpportunity.eligibilityState !== 'open' && (
                    <button
                      type="button"
                      disabled={openingSymbol === strongestOpportunity.symbol}
                      onClick={() => handleManualOpenOpp(strongestOpportunity)}
                      className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-bold whitespace-nowrap disabled:opacity-50 ${
                        isLiveMode
                          ? 'bg-amber-400 hover:bg-amber-300 text-[#120D02]'
                          : 'bg-[#10B981] hover:bg-[#0ea271] text-[#04140E]'
                      }`}
                    >
                      <span>
                        {openingSymbol === strongestOpportunity.symbol
                          ? isAr
                            ? 'جارٍ التنفيذ...'
                            : 'Executing...'
                          : isLiveMode
                            ? isAr
                              ? 'شراء ماركت حقيقي (Spot)'
                              : 'Live Spot Market Buy'
                            : isAr
                              ? 'دخول Spot تجريبي'
                              : 'Enter Spot Trade'}
                      </span>
                      <ArrowUpRight className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>
            </div>
          )}
        </section>

        {/* Runner-Up Top Opportunities Side-by-Side */}
        <section className="xl:col-span-5 rounded-2xl border border-[#1E293B] bg-[#0B1220] p-6 space-y-4">
          <div className="flex items-center justify-between gap-2 border-b border-[#182436] pb-3">
            <div>
              <h3 className="text-base font-bold text-white">
                {isAr ? 'الصفقات الأقوى التالية' : 'Next Strongest Spot Trades'}
              </h3>
              <p className="text-xs text-slate-400 mt-0.5">
                {isAr
                  ? 'أفضل العملات المرشحة بجوار الصفقة الأقوى للشراء المباشر بأمر Market'
                  : 'Runner-up highest-ranked pairs ready for immediate Market entry'}
              </p>
            </div>
            <span className="font-mono text-xs tabular-nums text-slate-400">
              {runnerUpOpportunities.length}
            </span>
          </div>

          {runnerUpOpportunities.length === 0 ? (
            <div className="rounded-xl border border-dashed border-[#1E2D47] bg-[#070D17] p-8 text-center text-xs text-slate-400">
              {isAr
                ? 'ستظهر الصفقات الأقوى التالية هنا بمجرد توفر أكثر من فرصة مؤهلة في الفحص.'
                : 'Additional qualified opportunities will appear here alongside #1.'}
            </div>
          ) : (
            <div className="space-y-2.5">
              {runnerUpOpportunities.map((opp, idx) => (
                <article
                  key={opp.symbol}
                  className="rounded-xl border border-[#182436] bg-[#070D17] px-3.5 py-3 flex items-center justify-between gap-3"
                >
                  <div className="min-w-0 space-y-1">
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-xs font-bold text-slate-500">
                        #{idx + 2}
                      </span>
                      <span className="font-mono text-sm font-bold text-white">
                        {opp.baseAsset}/USDT
                      </span>
                      <span className="font-mono text-[11px] text-sky-300">{opp.timeframe}</span>
                      <span className="font-mono text-xs font-bold text-emerald-400 tabular-nums">
                        {opp.compositeScore}
                      </span>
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
                      </span>
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => onOpenChart(opp.symbol, opp.timeframe)}
                      className="p-1.5 rounded-md border border-[#24344D] text-slate-300 hover:border-slate-500"
                      title={isAr ? 'عرض الشارت' : 'View Chart'}
                      aria-label={isAr ? `شارت ${opp.symbol}` : `${opp.symbol} Chart`}
                    >
                      <LineChart className="w-3.5 h-3.5" />
                    </button>
                    {onOpenOpportunity && opp.eligibilityState !== 'open' && (
                      <button
                        type="button"
                        disabled={openingSymbol === opp.symbol}
                        onClick={() => handleManualOpenOpp(opp)}
                        className={`px-2.5 py-1.5 rounded-md text-[11px] font-bold whitespace-nowrap disabled:opacity-50 ${
                          isLiveMode
                            ? 'bg-amber-400 hover:bg-amber-300 text-[#120D02]'
                            : 'bg-[#10B981] hover:bg-[#0ea271] text-[#04140E]'
                        }`}
                      >
                        {openingSymbol === opp.symbol
                          ? '...'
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
        </section>
      </div>

      {/* 4. Compact Recent Closed Results & Optional Lab Drawer */}
      <section className="rounded-2xl border border-[#1E293B] bg-[#0B1220] overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-3 px-6 py-4 border-b border-[#182436]">
          <div className="flex items-center gap-2">
            <BarChart3 className="w-4 h-4 text-emerald-400 shrink-0" />
            <h3 className="text-sm font-bold text-white">
              {isAr
                ? `أحدث النتائج المغلقة (${closedPositions.length})`
                : `Recent Closed Spot Trades (${closedPositions.length})`}
            </h3>
          </div>

          <div className="flex items-center gap-2.5">
            {closedPositions.length > 5 && (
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
                    ? `عرض الكل (${closedPositions.length})`
                    : `Show All (${closedPositions.length})`}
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
              ? 'لا توجد صفقات منتهية بعد — ستظهر النتائج المحققة هنا عند إغلاق أول صفقة.'
              : 'No closed Spot trades yet.'}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[720px] text-xs">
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
                          <span className="ms-1.5 text-[10px] font-semibold text-amber-300">
                            · Market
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
    </div>
  );
};
