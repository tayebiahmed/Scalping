import {
  Activity,
  AlertTriangle,
  BrainCircuit,
  Camera,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  ExternalLink,
  LineChart,
  Sparkles,
  Star,
  Wallet,
  X,
  XCircle,
} from 'lucide-react';
import React, { useEffect, useMemo, useState } from 'react';
import type { PlatformStrategy } from '../engine/platformTypes.ts';
import { getMemorySessionToken } from '../engine/platformClient.ts';
import { buildProInsightsSnapshot, type ProOpportunityInsight } from '../engine/proInsights.ts';
import type {
  BtcRegimeSnapshot,
  Language,
  PaperTradePosition,
  ScannerSettings,
  UnifiedScanResult,
} from '../engine/types.ts';
import { GRADE_OPERATIONS_TOKENS } from '../pro/styles/operationsTokens.ts';
import { formatCompactUsd, formatPct, formatPrice, formatTime } from '../utils/format.ts';
import { buildCopyableSignalText, pctDiffLabel } from '../utils/signalCopy.ts';
import { SetupImportanceIcon } from './SetupImportanceIcon.tsx';
import { SignalLadderBar } from './SignalLadderBar.tsx';
import { SignalMiniChart } from './SignalMiniChart.tsx';

interface SignalDetailDrawerProps {
  coin: UnifiedScanResult | null;
  lang: Language;
  isWatchlisted: boolean;
  btcRegime?: BtcRegimeSnapshot | null;
  platformStrategies?: PlatformStrategy[];
  settings?: ScannerSettings | null;
  paperPositions?: PaperTradePosition[];
  geminiExplain?: {
    symbol: string;
    loading: boolean;
    text: string | null;
    error: string | null;
    model?: string | null;
    generatedAt?: number | null;
  } | null;
  onClose: () => void;
  onToggleWatchlist: (symbol: string) => void;
  onOpenChart: (symbol: string) => void;
  onOpenAnalyst?: (symbol: string) => void;
  onOpenQuantIntel?: (symbol: string) => void;
  onOpenPaperSim?: (coin: UnifiedScanResult) => void;
  onExplainAi?: (symbol: string) => void;
  onOpenProIntelligence?: (symbol: string) => void;
}

type DrawerTab = 'overview' | 'strategies' | 'levels' | 'activity';

export const SignalDetailDrawer: React.FC<SignalDetailDrawerProps> = ({
  coin,
  lang,
  isWatchlisted,
  btcRegime = null,
  platformStrategies,
  settings,
  paperPositions = [],
  geminiExplain,
  onClose,
  onToggleWatchlist,
  onOpenChart,
  onOpenAnalyst,
  onOpenQuantIntel,
  onOpenPaperSim,
  onExplainAi,
  onOpenProIntelligence,
}) => {
  const isAr = lang === 'ar';
  const [activeTab, setActiveTab] = useState<DrawerTab>('overview');
  const [copiedField, setCopiedField] = useState<string | null>(null);
  const [simCapital, setSimCapital] = useState<number>(1000);
  const [simRiskPct, setSimRiskPct] = useState<number>(1);

  useEffect(() => {
    if (!coin) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [coin, onClose]);

  const proInsight = useMemo<ProOpportunityInsight | null>(() => {
    if (!coin) return null;
    const snap = buildProInsightsSnapshot([coin], btcRegime, {
      platformStrategies,
      settings,
    });
    return snap.items[0] || null;
  }, [coin, btcRegime, platformStrategies, settings]);

  const activePaperForSymbol = useMemo(() => {
    if (!coin) return null;
    return (
      paperPositions.find(
        (p) =>
          p.symbol === coin.symbol &&
          p.executionMode !== 'live_binance' &&
          ['open', 'tp1_partial', 'tp2_partial'].includes(p.status)
      ) || null
    );
  }, [coin, paperPositions]);

  const copyValue = async (key: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedField(key);
      setTimeout(() => setCopiedField(null), 1600);
    } catch {
      // Ignore clipboard failures
    }
  };

  const handleDownloadSnapshot = async () => {
    if (!coin) return;
    try {
      const url = `/api/telegram/preview-card?symbol=${encodeURIComponent(coin.symbol)}&theme=emerald_gold&lang=${lang}`;
      const token = getMemorySessionToken();
      const res = await fetch(url, {
        credentials: 'same-origin',
        headers: token ? { Authorization: `Bearer ${token}` } : undefined,
      });
      const blob = await res.blob();
      const blobUrl = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = blobUrl;
      a.download = `${coin.symbol}_Signal_Card.png`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(blobUrl);
    } catch {
      // Ignore snapshot fetch/download error
    }
  };

  const sim = useMemo(() => {
    if (!coin) return null;
    const refs = coin.referenceLevels;
    const entry = refs.entryPrice;
    const sl = refs.stopLoss;
    const stopDistance = Math.max(1e-9, entry - sl);
    const maxRiskUsd = Math.max(1, (simCapital * simRiskPct) / 100);
    const coinQty = maxRiskUsd / stopDistance;
    const posUsdt = coinQty * entry;
    const feePct = 0.002;
    const estPnl = (target: number) => coinQty * (target - entry) - posUsdt * feePct;

    return {
      maxRiskUsd,
      posUsdt,
      coinQty,
      tp1Usd: estPnl(refs.tp1),
      tp2Usd: estPnl(refs.tp2),
      tp3Usd: estPnl(refs.tp3),
    };
  }, [coin, simCapital, simRiskPct]);

  if (!coin) return null;

  const refs = coin.referenceLevels;
  const ind = coin.primaryIndicators;
  const ig = coin.ignition;
  const gradeTok = proInsight ? GRADE_OPERATIONS_TOKENS[proInsight.grade] : null;
  const liveDistPct = (target: number) => pctDiffLabel(target, coin.price);
  const ageSec = Math.max(0, Math.round((Date.now() - (coin.updatedAt || Date.now())) / 1000));
  const isStale = proInsight?.isStale || ageSec > 180;

  const levelRows = [
    {
      key: 'entry',
      label: isAr ? 'سعر الدخول المرجعي (افتراضي)' : 'Reference Entry (Simulated)',
      price: refs.entryPrice,
      accent: 'text-amber-300',
      vsEntry: `${formatPrice(refs.watchZoneLow)} – ${formatPrice(refs.watchZoneHigh)}`,
    },
    {
      key: 'close',
      label: isAr ? 'آخر شمعة مغلقة' : 'Last Closed Candle',
      price: refs.closedCandlePrice,
      accent: 'text-slate-100',
      vsEntry: pctDiffLabel(refs.closedCandlePrice, refs.entryPrice),
    },
    {
      key: 'sl',
      label: isAr ? 'وقف الخسارة المرجعي' : 'Stop Loss (Invalidation)',
      price: refs.stopLoss,
      accent: 'text-rose-400',
      vsEntry: pctDiffLabel(refs.stopLoss, refs.entryPrice),
    },
    {
      key: 'tp1',
      label: isAr ? 'الهدف الأول TP1' : 'Target TP1',
      price: refs.tp1,
      accent: 'text-emerald-300',
      vsEntry: pctDiffLabel(refs.tp1, refs.entryPrice),
    },
    {
      key: 'tp2',
      label: isAr ? 'الهدف الثاني TP2' : 'Target TP2',
      price: refs.tp2,
      accent: 'text-emerald-300',
      vsEntry: pctDiffLabel(refs.tp2, refs.entryPrice),
    },
    {
      key: 'tp3',
      label: isAr ? 'الهدف الثالث TP3' : 'Target TP3',
      price: refs.tp3,
      accent: 'text-cyan-300',
      vsEntry: pctDiffLabel(refs.tp3, refs.entryPrice),
    },
  ];

  const geminiMatchesSymbol = geminiExplain && geminiExplain.symbol === coin.symbol;

  return (
    <div
      dir={isAr ? 'rtl' : 'ltr'}
      className="signal-detail-overlay fixed inset-0 z-50 flex justify-end bg-black/75 backdrop-blur-xs"
      onClick={onClose}
    >
      <aside
        role="dialog"
        aria-modal="true"
        aria-label={`${coin.symbol} signal details`}
        onClick={(e) => e.stopPropagation()}
        className="signal-detail-panel flex h-full w-full max-w-3xl flex-col divide-y divide-[#172236] overflow-y-auto border-s border-[#1E2D47] bg-[#070D19] text-slate-100"
      >
        {/* Top Sticky Command Header */}
        <div className="sticky top-0 z-10 flex flex-wrap items-center justify-between gap-3 border-b border-[#1E2D47] bg-[#070D19]/95 px-5 py-4 backdrop-blur">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-slate-400">
              {gradeTok && proInsight && (
                <span className={`font-mono font-black ${gradeTok.text}`}>
                  PRO {proInsight.grade} ({proInsight.compositeScore})
                </span>
              )}
              <span aria-hidden="true">·</span>
              <span className="font-mono tabular-nums font-bold text-amber-300">#{coin.rank}</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono uppercase text-slate-300">
                {coin.scalpingExplosion?.timeframe || coin.earlyDetection.timeframe}
              </span>
              <span aria-hidden="true">·</span>
              <span className={`inline-flex items-center gap-1 font-mono ${isStale ? 'text-amber-300' : 'text-cyan-300'}`}>
                <Clock className="h-3 w-3" />
                {isStale ? (isAr ? 'متأخر' : 'STALE') : `LIVE ${ageSec}s`}
              </span>
              <span aria-hidden="true">·</span>
              <SetupImportanceIcon item={coin} lang={lang} size="xs" showLabel />
            </div>

            <div className="mt-1 flex flex-wrap items-baseline gap-2.5">
              <span className="self-center">
                <SetupImportanceIcon item={coin} lang={lang} size="md" />
              </span>
              <h2 className="font-mono text-xl font-black tracking-tight text-white">
                {coin.symbol}
              </h2>
              <span className="font-mono tabular-nums text-xl font-bold text-white">
                ${formatPrice(coin.price)}
              </span>
              <span
                className={`font-mono tabular-nums text-xs font-bold ${
                  coin.priceChangePercent >= 0 ? 'text-emerald-300' : 'text-rose-400'
                }`}
              >
                {formatPct(coin.priceChangePercent)}
              </span>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-1.5">
            <button
              type="button"
              onClick={() => copyValue('full', buildCopyableSignalText(coin, lang))}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#283B5E] bg-[#0F192D] px-2.5 py-1.5 text-xs font-medium text-white hover:bg-[#172643]"
            >
              {copiedField === 'full' ? (
                <Check className="h-3.5 w-3.5 text-emerald-400" />
              ) : (
                <Copy className="h-3.5 w-3.5 text-amber-300" />
              )}
              <span>
                {copiedField === 'full' ? (isAr ? 'تم النسخ' : 'Copied') : isAr ? 'نسخ' : 'Copy'}
              </span>
            </button>

            <button
              type="button"
              onClick={handleDownloadSnapshot}
              title={isAr ? 'تحميل بطاقة PNG' : 'Download PNG Signal Card'}
              className="rounded-lg border border-[#283B5E] bg-[#0F192D] p-2 text-slate-300 hover:text-emerald-300"
            >
              <Camera className="h-4 w-4 text-emerald-400" />
            </button>

            <button
              type="button"
              onClick={() => onToggleWatchlist(coin.symbol)}
              className={`rounded-lg border p-2 transition-colors ${
                isWatchlisted
                  ? 'border-amber-400/50 bg-amber-400/10 text-amber-300'
                  : 'border-[#1E2D47] text-slate-400 hover:text-white'
              }`}
              aria-label="Watchlist"
            >
              <Star className="h-4 w-4" fill={isWatchlisted ? 'currentColor' : 'none'} />
            </button>

            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-[#1E2D47] p-2 text-slate-400 hover:text-white"
              aria-label="Close"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Navigation Tabs */}
        <div className="flex items-center gap-1.5 overflow-x-auto bg-[#091020] px-5 py-2.5">
          {(
            [
              { id: 'overview', label: isAr ? 'نظرة عامة والشارت' : 'Overview & Charts' },
              { id: 'strategies', label: isAr ? 'توافق الاستراتيجيات' : 'Strategy Votes' },
              { id: 'levels', label: isAr ? 'المستويات والمحاكاة' : 'Levels & Risk Sim' },
              { id: 'activity', label: isAr ? 'السياق والشرح الذكي' : 'Timeline & Explain' },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`whitespace-nowrap rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
                activeTab === tab.id
                  ? 'border border-cyan-400/45 bg-cyan-400/15 text-cyan-200'
                  : 'border border-transparent text-slate-400 hover:bg-white/5 hover:text-white'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {/* TAB 1: Overview & Interactive Chart */}
        {activeTab === 'overview' && (
          <div className="space-y-4 px-5 py-4">
            <SignalMiniChart coin={coin} lang={lang} />

            <SignalLadderBar
              progressPct={ig?.ladderProgressPct ?? 25}
              phase={ig?.ladderPhase}
              labelAr={ig?.ladderLabelAr}
              labelEn={ig?.ladderLabelEn}
              lang={lang}
            />

            {/* Key Market Telemetry Grid */}
            <div className="grid grid-cols-3 gap-3 border-t border-[#172236] pt-3 font-mono tabular-nums text-[11px] sm:grid-cols-6">
              <div>
                <div className="text-slate-500">{isAr ? 'الاعتمادية' : 'Reliability'}</div>
                <div className="font-bold text-emerald-300">
                  {coin.reliabilityScore ?? coin.totalScore}%
                </div>
              </div>
              <div>
                <div className="text-slate-500">R:R</div>
                <div className="font-bold text-amber-300">{refs.riskRewardRatio}:1</div>
              </div>
              <div>
                <div className="text-slate-500">Taker Buy</div>
                <div className="font-bold text-emerald-300">
                  {(ig?.takerBuyPct ?? 50).toFixed(1)}%
                </div>
              </div>
              <div>
                <div className="text-slate-500">Trades</div>
                <div className="font-bold text-blue-300">
                  {(ig?.tradesSurgeRatio ?? 1).toFixed(2)}x
                </div>
              </div>
              <div>
                <div className="text-slate-500">Spread</div>
                <div className="text-slate-200">
                  {ig?.spreadPct !== null && ig?.spreadPct !== undefined
                    ? `${ig.spreadPct.toFixed(3)}%`
                    : '—'}
                </div>
              </div>
              <div>
                <div className="text-slate-500">24h Vol</div>
                <div className="text-slate-200">{formatCompactUsd(coin.quoteVolume)}</div>
              </div>
            </div>

            {proInsight && (
              <div className="rounded-xl border border-[#1A2740] bg-[#091120] p-3.5 space-y-2 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-bold text-cyan-200">
                    {isAr ? 'التفسير التعليمي للحالة' : 'Educational Market Summary'}
                  </span>
                  <span className="font-mono text-[10px] text-slate-400">
                    BTC: {isAr ? proInsight.btcContext.labelAr : proInsight.btcContext.labelEn}
                  </span>
                </div>
                <p className="leading-relaxed text-slate-300">
                  {isAr ? proInsight.educationalNoteAr : proInsight.educationalNoteEn}
                </p>
              </div>
            )}
          </div>
        )}

        {/* TAB 2: Strategy Votes & Conflict Breakdown */}
        {activeTab === 'strategies' && (
          <div className="space-y-4 px-5 py-4">
            {proInsight && (
              <div className="space-y-2">
                <div className="flex items-center justify-between text-xs">
                  <h3 className="font-bold text-white">
                    {isAr ? 'محركات ScalpingDZ الموحدة (12 استراتيجية)' : 'Unified Strategy Engines (12 Votes)'}
                  </h3>
                  <span className="font-mono tabular-nums text-xs">
                    <span className="text-emerald-300">+{proInsight.alignedStrategies.length}</span>
                    {' / '}
                    <span className="text-purple-300">!{proInsight.conflictingStrategies.length}</span>
                  </span>
                </div>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 text-xs">
                  {proInsight.strategyVotes.map((v) => {
                    const tone =
                      v.status === 'DISABLED' || v.status === 'PAUSED'
                        ? 'border-slate-800 bg-slate-900/50 text-slate-500'
                        : v.aligned
                          ? 'border-emerald-500/35 bg-emerald-500/10 text-emerald-200'
                          : v.conflicting
                            ? 'border-purple-500/35 bg-purple-500/10 text-purple-200'
                            : 'border-[#1A2740] bg-[#080F1D] text-slate-300';
                    return (
                      <div key={v.id} className={`rounded-xl border p-2.5 ${tone}`}>
                        <div className="flex items-center justify-between gap-2">
                          <span className="inline-flex items-center gap-1.5 font-semibold">
                            {v.aligned ? (
                              <CheckCircle2 className="h-3.5 w-3.5 text-emerald-300" />
                            ) : v.conflicting ? (
                              <XCircle className="h-3.5 w-3.5 text-purple-300" />
                            ) : (
                              <Activity className="h-3.5 w-3.5 text-slate-400" />
                            )}
                            <span>{isAr ? v.nameAr : v.nameEn}</span>
                          </span>
                          <span className="font-mono tabular-nums font-bold">
                            {v.insufficientData ? '—' : v.score}
                          </span>
                        </div>
                        <div className="mt-1 text-[10px] opacity-80">
                          {isAr ? v.summaryAr : v.summaryEn}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {coin.preExplosion && (
              <div className="space-y-2.5 border-t border-[#172236] pt-3 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h4 className="font-bold text-amber-300">
                    {isAr
                      ? `محرك ما قبل الانفجار (${coin.preExplosion.preExplosionScore}/100) · ${coin.preExplosion.lifecycle.stageAr}`
                      : `Pre-Explosion Engine (${coin.preExplosion.preExplosionScore}/100) · ${coin.preExplosion.lifecycle.stageEn}`}
                  </h4>
                  <span className="font-mono tabular-nums text-[11px] text-slate-400">
                    Res ${formatPrice(coin.preExplosion.lifecycle.nearestResistance)} (
                    {coin.preExplosion.lifecycle.distanceToBreakoutPct >= 0 ? '+' : ''}
                    {coin.preExplosion.lifecycle.distanceToBreakoutPct}%)
                  </span>
                </div>
                <div className="grid grid-cols-2 gap-2 font-mono tabular-nums text-[11px] sm:grid-cols-4">
                  <div className="rounded-lg border border-[#172236] bg-[#060A13] px-2.5 py-2">
                    <div className="text-slate-400">{isAr ? 'التجميع' : 'Accum'}</div>
                    <div className="font-bold text-emerald-300">
                      {coin.preExplosion.accumulation.accumulationScore}/100
                    </div>
                  </div>
                  <div className="rounded-lg border border-[#172236] bg-[#060A13] px-2.5 py-2">
                    <div className="text-slate-400">{isAr ? 'ضغط BB/KC' : 'Squeeze'}</div>
                    <div className="font-bold text-cyan-300">
                      BB {coin.preExplosion.squeeze.bbWidthPercentile.toFixed(0)}%
                    </div>
                  </div>
                  <div className="rounded-lg border border-[#172236] bg-[#060A13] px-2.5 py-2">
                    <div className="text-slate-400">{isAr ? 'تدفق CVD' : 'Order Flow'}</div>
                    <div className="font-bold text-white">
                      {coin.preExplosion.orderFlow.takerBuyPct}%
                    </div>
                  </div>
                  <div className="rounded-lg border border-[#172236] bg-[#060A13] px-2.5 py-2">
                    <div className="text-slate-400">{isAr ? 'توافق MTF' : 'MTF Matrix'}</div>
                    <div
                      className={`font-bold ${
                        coin.preExplosion.mtfMatrix.hasConflict ? 'text-rose-400' : 'text-emerald-300'
                      }`}
                    >
                      {coin.preExplosion.mtfMatrix.alignmentScore}%
                    </div>
                  </div>
                </div>
              </div>
            )}
          </div>
        )}

        {/* TAB 3: Precision Levels Matrix & Educational Risk Simulator */}
        {activeTab === 'levels' && (
          <div className="space-y-4 px-5 py-4">
            <div className="space-y-2.5">
              <div className="flex items-center justify-between text-xs">
                <h3 className="font-bold text-white">
                  {isAr
                    ? 'مستويات المراقبة والمحاكاة (انقر لنسخ السعر)'
                    : 'Simulated Reference Matrix (Click to Copy)'}
                </h3>
                <span className="font-mono tabular-nums text-[11px] text-slate-400">
                  ATR: ${formatPrice(ind.atr)} ({ind.atrPct.toFixed(2)}%)
                </span>
              </div>
              <div className="divide-y divide-[#172236] rounded-lg border border-[#172236] bg-[#060A13]">
                {levelRows.map((row) => (
                  <div
                    key={row.key}
                    className="flex items-center justify-between gap-3 px-3 py-2 text-xs hover:bg-[#0D1526]"
                  >
                    <span className="font-medium text-slate-300">{row.label}</span>
                    <div className="flex items-center gap-4 font-mono tabular-nums">
                      <span className="hidden text-[11px] text-slate-500 sm:inline">
                        {isAr ? 'عن الحالي:' : 'vs Live:'} {liveDistPct(row.price)}
                      </span>
                      <span className="w-24 truncate text-end text-[11px] text-slate-400">
                        {row.vsEntry}
                      </span>
                      <button
                        type="button"
                        onClick={() => copyValue(row.key, formatPrice(row.price))}
                        className={`inline-flex min-w-[95px] items-center justify-end gap-1.5 font-bold hover:underline ${row.accent}`}
                      >
                        <span>${formatPrice(row.price)}</span>
                        {copiedField === row.key ? (
                          <Check className="h-3 w-3 text-emerald-400" />
                        ) : (
                          <Copy className="h-3 w-3 text-slate-500" />
                        )}
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {sim && (
              <div className="space-y-3 border-t border-[#172236] pt-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-xs font-bold text-white">
                    {isAr
                      ? 'حاسبة محاكاة حجم المركز الافتراضي'
                      : 'Educational Position Size Simulator'}
                  </h3>
                  <span className="text-[11px] text-slate-500">
                    {isAr ? 'محاكاة تعليمية شاملة عمولة 0.2%' : 'Analytical only (0.2% fee est.)'}
                  </span>
                </div>
                <div className="grid grid-cols-1 gap-3 text-xs sm:grid-cols-2">
                  <label className="space-y-1">
                    <span className="block text-slate-400">
                      {isAr ? 'رأس المال الافتراضي (USDT)' : 'Simulated Capital (USDT)'}
                    </span>
                    <input
                      type="number"
                      min={10}
                      step={50}
                      value={simCapital}
                      onChange={(e) => setSimCapital(Math.max(10, Number(e.target.value) || 100))}
                      className="w-full rounded-lg border border-[#1E2D47] bg-[#060A13] px-3 py-1.5 font-mono text-white"
                    />
                  </label>
                  <div className="space-y-1">
                    <span className="block text-slate-400">
                      {isAr ? 'نسبة المخاطرة الافتراضية' : 'Risk Per Trade (%)'}
                    </span>
                    <div className="flex items-center gap-1.5">
                      {[0.5, 1, 2, 3].map((r) => (
                        <button
                          key={r}
                          type="button"
                          onClick={() => setSimRiskPct(r)}
                          className={`flex-1 rounded-lg border py-1.5 font-mono text-xs transition-colors ${
                            simRiskPct === r
                              ? 'border-amber-400 bg-amber-400 font-bold text-[#050912]'
                              : 'border-[#1E2D47] bg-[#060A13] text-slate-300'
                          }`}
                        >
                          {r}%
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
                <div className="grid grid-cols-3 gap-2 border-t border-[#172236] pt-2 font-mono tabular-nums text-xs sm:grid-cols-6">
                  <div>
                    <div className="text-[10px] text-slate-500">{isAr ? 'المخاطرة' : 'Max Risk'}</div>
                    <div className="font-bold text-rose-400">-${sim.maxRiskUsd.toFixed(2)}</div>
                  </div>
                  <div>
                    <div className="text-[10px] text-slate-500">{isAr ? 'المركز' : 'Size'}</div>
                    <div className="font-bold text-white">${sim.posUsdt.toFixed(0)}</div>
                  </div>
                  <div>
                    <div className="text-[10px] text-slate-500">{isAr ? 'الكمية' : 'Qty'}</div>
                    <div className="truncate text-slate-200">
                      {sim.coinQty >= 100 ? sim.coinQty.toFixed(1) : sim.coinQty.toFixed(4)}
                    </div>
                  </div>
                  <div>
                    <div className="text-[10px] text-slate-500">TP1</div>
                    <div className="font-bold text-emerald-300">+${sim.tp1Usd.toFixed(2)}</div>
                  </div>
                  <div>
                    <div className="text-[10px] text-slate-500">TP2</div>
                    <div className="font-bold text-emerald-300">+${sim.tp2Usd.toFixed(2)}</div>
                  </div>
                  <div>
                    <div className="text-[10px] text-slate-500">TP3</div>
                    <div className="font-bold text-cyan-300">+${sim.tp3Usd.toFixed(2)}</div>
                  </div>
                </div>
              </div>
            )}
          </div>
        )}

        {/* TAB 4: Activity Timeline, Warnings, Simulation State & Gemini Explain */}
        {activeTab === 'activity' && (
          <div className="space-y-4 px-5 py-4 text-xs">
            <div className="rounded-xl border border-[#1A2740] bg-[#091120] p-3.5 space-y-2">
              <div className="flex items-center justify-between">
                <span className="font-bold text-white">
                  {isAr ? 'حالة المحاكاة الورقية للزوج' : 'Paper Simulation Status'}
                </span>
                {activePaperForSymbol ? (
                  <span className="font-mono font-bold text-emerald-300">
                    {isAr ? 'مفتوحة ورقياً' : 'OPEN IN PAPER'}
                  </span>
                ) : (
                  <span className="font-mono text-slate-400">
                    {proInsight?.paperEligible
                      ? isAr
                        ? 'مؤهلة للمحاكاة'
                        : 'Eligible for Simulation'
                      : isAr
                        ? 'غير مؤهلة حالياً'
                        : 'Not Eligible'}
                  </span>
                )}
              </div>
              {activePaperForSymbol && (
                <div className="font-mono tabular-nums text-[11px] text-slate-300">
                  Entry ${formatPrice(activePaperForSymbol.entryPrice)} · PnL{' '}
                  <span
                    className={
                      activePaperForSymbol.unrealizedPnlUsd >= 0
                        ? 'text-emerald-300'
                        : 'text-rose-400'
                    }
                  >
                    ${activePaperForSymbol.unrealizedPnlUsd.toFixed(2)}
                  </span>
                </div>
              )}
              {onOpenPaperSim && proInsight?.paperEligible && !activePaperForSymbol && (
                <button
                  type="button"
                  onClick={() => onOpenPaperSim(coin)}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-400/40 bg-emerald-500/15 px-3 py-1.5 text-[11px] font-bold text-emerald-200 hover:bg-emerald-500/25"
                >
                  <Wallet className="h-3.5 w-3.5" />
                  <span>{isAr ? 'فتح صفقة محاكاة ورقية' : 'Open Paper Simulation'}</span>
                </button>
              )}
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="rounded-xl border border-[#1A2740] bg-[#060B16] p-3">
                <div className="mb-1.5 font-semibold text-emerald-300">
                  {isAr ? 'أدلة القوة المتحققة' : 'Confirmed Reasons'}
                </div>
                <ul className="space-y-1 text-slate-300">
                  {(ig
                    ? isAr
                      ? ig.reasonsAr
                      : ig.reasonsEn
                    : isAr
                      ? coin.appearanceReasonsAr
                      : coin.appearanceReasonsEn
                  ).map((txt, idx) => (
                    <li key={idx}>✓ {txt}</li>
                  ))}
                </ul>
              </div>
              <div className="rounded-xl border border-[#1A2740] bg-[#060B16] p-3">
                <div className="mb-1.5 font-semibold text-rose-300">
                  {isAr ? 'تحذيرات المخاطر والاستبعاد' : 'Warnings & Exclusions'}
                </div>
                <ul className="space-y-1 text-slate-300">
                  {(isAr ? coin.negativeFactorsAr : coin.negativeFactorsEn).length > 0 ? (
                    (isAr ? coin.negativeFactorsAr : coin.negativeFactorsEn).map((w, idx) => (
                      <li key={idx} className="flex items-start gap-1">
                        <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-300" />
                        <span>{w}</span>
                      </li>
                    ))
                  ) : (
                    <li className="text-slate-500">
                      {isAr ? 'لا توجد تحذيرات إضافية' : 'No critical warnings'}
                    </li>
                  )}
                </ul>
              </div>
            </div>

            {onExplainAi && (
              <div className="rounded-xl border border-purple-500/35 bg-purple-950/20 p-3.5 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-bold text-purple-200">
                    {isAr ? 'التفسير التحليلي الذكي (Gemini)' : 'AI Educational Explanation'}
                  </span>
                  <button
                    type="button"
                    onClick={() => onExplainAi(coin.symbol)}
                    disabled={Boolean(geminiMatchesSymbol && geminiExplain?.loading)}
                    className="inline-flex items-center gap-1 rounded-lg border border-purple-400/40 bg-purple-500/20 px-2.5 py-1 text-[11px] font-semibold text-purple-100 hover:bg-purple-500/30 disabled:opacity-50"
                  >
                    <Sparkles className="h-3.5 w-3.5" />
                    <span>
                      {geminiMatchesSymbol && geminiExplain?.loading
                        ? isAr
                          ? 'جاري التحليل...'
                          : 'Generating...'
                        : isAr
                          ? 'توليد شرح Gemini'
                          : 'Explain with Gemini'}
                    </span>
                  </button>
                </div>
                {geminiMatchesSymbol && geminiExplain?.text && (
                  <p className="whitespace-pre-line text-xs leading-relaxed text-slate-200">
                    {geminiExplain.text}
                  </p>
                )}
                {geminiMatchesSymbol && geminiExplain?.error && (
                  <p className="text-[11px] text-rose-300">{geminiExplain.error}</p>
                )}
              </div>
            )}
          </div>
        )}

        {/* Sticky Footer Actions */}
        <div className="mt-auto flex flex-wrap items-center justify-between gap-3 bg-[#050912] px-5 py-4">
          <span className="font-mono tabular-nums text-[11px] text-slate-500">
            {isAr ? 'تحديث:' : 'Updated:'} {formatTime(coin.updatedAt, lang)} · LIVE MARKET DATA
          </span>
          <div className="flex flex-wrap items-center gap-2">
            {onOpenProIntelligence && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenProIntelligence(coin.symbol);
                }}
                className="inline-flex items-center gap-1.5 rounded-lg border border-cyan-400/35 bg-cyan-400/10 px-3 py-2 text-xs font-semibold text-cyan-200 hover:bg-cyan-400/20"
              >
                <Activity className="h-3.5 w-3.5" />
                <span>{isAr ? 'صفحة PRO الكاملة' : 'Full PRO Intel'}</span>
              </button>
            )}
            {onOpenQuantIntel && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenQuantIntel(coin.symbol);
                }}
                className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-500/40 bg-[#121D33] px-3 py-2 text-xs font-semibold text-emerald-300 hover:bg-[#192844]"
              >
                <BrainCircuit className="h-3.5 w-3.5 text-emerald-400" />
                <span>{isAr ? 'Quant 5Q' : '5Q Quant'}</span>
              </button>
            )}
            {onOpenAnalyst && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenAnalyst(coin.symbol);
                }}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[#283B5E] bg-[#162238] px-3 py-2 text-xs font-semibold text-white hover:bg-[#1E2E4A]"
              >
                <Sparkles className="h-3.5 w-3.5 text-amber-300" />
                <span>{isAr ? 'المحلل' : 'Analyst'}</span>
              </button>
            )}
            <a
              href={coin.binanceUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#1E2D47] px-3 py-2 text-xs font-medium text-slate-200 hover:border-[#334C75] hover:text-white"
            >
              <ExternalLink className="h-3.5 w-3.5 text-amber-300" />
              <span>Binance Spot</span>
            </a>
            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenChart(coin.symbol);
              }}
              className="inline-flex items-center gap-1.5 rounded-lg bg-amber-400 px-4 py-2 text-xs font-bold text-[#050912] hover:bg-amber-300"
            >
              <LineChart className="h-3.5 w-3.5" />
              <span>{isAr ? 'فتح الشارت الكامل' : 'Full Chart'}</span>
            </button>
          </div>
        </div>
      </aside>
    </div>
  );
};
