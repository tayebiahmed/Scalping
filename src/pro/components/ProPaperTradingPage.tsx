import React, { useMemo, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  ArrowLeft,
  Bot,
  CheckCircle2,
  LogOut,
  PauseCircle,
  PlayCircle,
  ShieldCheck,
  Wallet,
  XCircle,
} from 'lucide-react';
import type { BinanceSpotStatus } from '../../components/PaperPortfolioView.tsx';
import type { ProOpportunityInsight } from '../../engine/proInsights.ts';
import type {
  BtcRegimeSnapshot,
  Language,
  PaperPortfolioConfig,
  PaperPortfolioState,
  PaperPortfolioStats,
  PaperTradePosition,
  UnifiedScanResult,
} from '../../engine/types.ts';
import { buildProInsightsSnapshot } from '../../engine/proInsights.ts';

interface Props {
  lang: Language;
  results: UnifiedScanResult[];
  btcRegime: BtcRegimeSnapshot | null;
  paperPortfolio: PaperPortfolioState;
  paperStats: PaperPortfolioStats;
  binanceSpotStatus: BinanceSpotStatus | null;
  onUpdateConfig: (patch: Partial<PaperPortfolioConfig>) => Promise<{ ok: boolean; error?: string } | void>;
  onOpenPaperTrade: (coin: UnifiedScanResult) => Promise<{ ok: boolean; error?: string } | void>;
  onClosePosition: (positionId: string) => Promise<{ ok: boolean; error?: string } | void>;
  onNavigate: (path: string) => void;
  onLogout: () => void;
}

const fmtUsd = (value: number) =>
  Number.isFinite(value)
    ? value.toLocaleString('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 2 })
    : '—';

const fmtPrice = (value: number) => {
  if (!Number.isFinite(value) || value <= 0) return '—';
  return value >= 1 ? `$${value.toFixed(4)}` : `$${value.toFixed(6)}`;
};

export const ProPaperTradingPage: React.FC<Props> = ({
  lang,
  results,
  btcRegime,
  paperPortfolio,
  paperStats,
  binanceSpotStatus,
  onUpdateConfig,
  onOpenPaperTrade,
  onClosePosition,
  onNavigate,
  onLogout,
}) => {
  const ar = lang === 'ar';
  const [busySymbol, setBusySymbol] = useState<string | null>(null);
  const [busyConfig, setBusyConfig] = useState(false);
  const [feedback, setFeedback] = useState<{ ok: boolean; text: string } | null>(null);

  const snapshot = useMemo(
    () => buildProInsightsSnapshot(results, btcRegime),
    [results, btcRegime]
  );

  // Strict separation: Pro Paper Auto Trading manages `executionMode !== 'live_binance'`
  const paperPositions = useMemo(
    () => paperPortfolio.positions.filter((p) => p.executionMode !== 'live_binance'),
    [paperPortfolio.positions]
  );

  const openPositions = useMemo(
    () => paperPositions.filter((p) => ['open', 'tp1_partial', 'tp2_partial'].includes(p.status)),
    [paperPositions]
  );

  const closedTrades = useMemo(
    () =>
      paperPositions
        .filter((p) => !['open', 'tp1_partial', 'tp2_partial'].includes(p.status))
        .sort((a, b) => (b.closedAt || b.updatedAt) - (a.closedAt || a.updatedAt)),
    [paperPositions]
  );

  const openSymbolsSet = useMemo(
    () => new Set(openPositions.map((p) => p.symbol)),
    [openPositions]
  );

  const [sortMode, setSortMode] = useState<'importance' | 'profit' | 'strength'>('importance');

  const eligibleInsights = useMemo(() => {
    const base = snapshot.items.filter((item) => item.grade === 'A' || item.grade === 'B');
    const getProfitPct = (it: ProOpportunityInsight) =>
      it.levels.entry > 0 && it.levels.tp1 > it.levels.entry
        ? ((it.levels.tp1 - it.levels.entry) / it.levels.entry) * 100
        : 0;
    const getImportance = (it: ProOpportunityInsight) =>
      Math.round(
        it.compositeScore * 0.55 +
          Math.min(20, it.alignedStrategies.length * 4) +
          Math.min(10, getProfitPct(it) * 2.5) +
          (it.unusualVolume ? 6 : 0) +
          (it.grade === 'A' ? 9 : 4)
      );

    return [...base]
      .sort((a, b) => {
        if (sortMode === 'profit') {
          const dp = getProfitPct(b) - getProfitPct(a);
          if (Math.abs(dp) > 0.01) return dp;
        } else if (sortMode === 'strength') {
          if (b.alignedStrategies.length !== a.alignedStrategies.length) {
            return b.alignedStrategies.length - a.alignedStrategies.length;
          }
          if (b.compositeScore !== a.compositeScore) return b.compositeScore - a.compositeScore;
        }
        const impDiff = getImportance(b) - getImportance(a);
        if (impDiff !== 0) return impDiff;
        return b.compositeScore - a.compositeScore;
      })
      .slice(0, 18);
  }, [snapshot.items, sortMode]);

  const handleToggleAuto = async () => {
    setBusyConfig(true);
    setFeedback(null);
    try {
      const next = !paperPortfolio.config.autoTradingEnabled;
      const res = await onUpdateConfig({
        autoTradingEnabled: next,
        executionMode: 'paper',
      });
      if (res && res.ok === false) {
        setFeedback({ ok: false, text: res.error || (ar ? 'تعذر تحديث حالة التشغيل الآلي' : 'Failed to toggle auto-trading') });
      } else {
        setFeedback({
          ok: true,
          text: next
            ? ar ? 'تم تفعيل المحاكاة الورقية التلقائية (PAPER)' : 'Paper auto-simulation resumed'
            : ar ? 'تم إيقاف المحاكاة الورقية مؤقتاً' : 'Paper auto-simulation paused',
        });
      }
    } finally {
      setBusyConfig(false);
    }
  };

  const handleSimulate = async (insight: ProOpportunityInsight) => {
    if (openSymbolsSet.has(insight.symbol)) {
      setFeedback({
        ok: false,
        text: ar ? `يوجد مركز ورقي مفتوح بالفعل لـ ${insight.symbol}` : `Duplicate open paper position blocked for ${insight.symbol}`,
      });
      return;
    }
    const rawCoin = results.find((r) => r.symbol === insight.symbol);
    if (!rawCoin) return;
    setBusySymbol(insight.symbol);
    setFeedback(null);
    try {
      const res = await onOpenPaperTrade(rawCoin);
      if (res && res.ok === false) {
        setFeedback({ ok: false, text: res.error || (ar ? 'رفض المحاكي فتح الصفقة' : 'Simulator declined entry') });
      } else {
        setFeedback({
          ok: true,
          text: ar
            ? `تم فتح صفقة محاكاة ورقية لـ ${insight.symbol} (الفئة ${insight.grade})`
            : `Opened PAPER simulation for ${insight.symbol} (Grade ${insight.grade})`,
        });
      }
    } finally {
      setBusySymbol(null);
    }
  };

  const handleClose = async (pos: PaperTradePosition) => {
    setBusySymbol(pos.id);
    setFeedback(null);
    try {
      const res = await onClosePosition(pos.id);
      if (res && res.ok === false) {
        setFeedback({ ok: false, text: res.error || (ar ? 'تعذر إغلاق المركز' : 'Failed to close position') });
      } else {
        setFeedback({
          ok: true,
          text: ar ? `تم إغلاق المركز الورقي لـ ${pos.symbol} وحفظه في السجل.` : `Closed PAPER position for ${pos.symbol}.`,
        });
      }
    } finally {
      setBusySymbol(null);
    }
  };

  const cfg = paperPortfolio.config;

  return (
    <div dir={ar ? 'rtl' : 'ltr'} className="min-h-screen bg-[#060A13] text-slate-100">
      <header className="sticky top-0 z-20 flex flex-wrap items-center justify-between gap-3 border-b border-[#1B2942] bg-[#080E1A]/95 px-4 py-3 backdrop-blur">
        <div className="flex items-center gap-3">
          <div className="rounded-xl border border-emerald-400/25 bg-emerald-500/10 p-2 text-emerald-300">
            <Wallet className="h-5 w-5" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="font-black">
                ScalpingDZ <span className="text-cyan-300">Pro</span>
              </h1>
              <span className="rounded border border-emerald-500/35 bg-emerald-500/15 px-2 py-0.5 text-[9px] font-bold text-emerald-300">
                PAPER SIMULATION
              </span>
            </div>
            <p className="text-[10px] text-slate-500">
              {ar ? 'التداول الورقي التلقائي وإدارة المخاطر الافتراضية' : 'Paper auto-trading & virtual risk management'}
            </p>
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          <button onClick={() => onNavigate('/pro')} className="rounded-lg border border-slate-700 px-3 py-2 text-xs">
            <ArrowLeft className="inline h-3 w-3" /> {ar ? 'لوحة القيادة' : 'Command Center'}
          </button>
          <button onClick={() => onNavigate('/pro/opportunities')} className="rounded-lg border border-slate-700 px-3 py-2 text-xs">
            {ar ? 'مركز الفرص' : 'Opportunities'}
          </button>
          <button onClick={() => onNavigate('/pro/performance')} className="rounded-lg border border-slate-700 px-3 py-2 text-xs">
            {ar ? 'النتائج والأداء' : 'Performance'}
          </button>
          <button onClick={onLogout} aria-label={ar ? 'تسجيل الخروج' : 'Sign out'} className="rounded-lg border border-slate-700 p-2">
            <LogOut className="h-4 w-4" />
          </button>
        </div>
      </header>

      <main className="mx-auto max-w-[1650px] space-y-5 p-4 sm:p-6">
        {/* Top Hero + Pause/Resume Control */}
        <section className="flex flex-wrap items-center justify-between gap-4 rounded-3xl border border-emerald-400/20 bg-gradient-to-br from-[#0C2122] via-[#0B1424] to-[#080E1A] p-5">
          <div>
            <div className="text-[10px] font-bold tracking-widest text-emerald-300">
              {ar ? 'الباب الخامس · المحاكاة الورقية الآلية' : 'SECTION 05 · PAPER AUTO TRADING'}
            </div>
            <h2 className="mt-1.5 text-2xl font-black text-white">
              {ar ? 'محفظة المحاكاة التلقائية المعزولة' : 'Isolated Virtual Auto-Trading Desk'}
            </h2>
            <p className="mt-1 max-w-3xl text-xs leading-6 text-slate-400">
              {ar
                ? 'بيئة محاكاة افتراضية بالكامل تحسب رسوم التداول والانزلاق السعري وتمنع تكرار المراكز المفتوحة لنفس العملة، ومعزولة كلياً عن أي أوامر حقيقية.'
                : 'Fully virtual simulation enforcing trading fees, slippage modeling, and duplicate open-position prevention — strictly isolated from real-money execution.'}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              disabled={busyConfig}
              onClick={handleToggleAuto}
              className={`inline-flex items-center gap-2 rounded-xl border px-4 py-3 text-xs font-bold transition ${
                cfg.autoTradingEnabled
                  ? 'border-amber-400/40 bg-amber-500/15 text-amber-200 hover:bg-amber-500/25'
                  : 'border-emerald-400/40 bg-emerald-500/15 text-emerald-200 hover:bg-emerald-500/25'
              }`}
            >
              {cfg.autoTradingEnabled ? (
                <>
                  <PauseCircle className="h-4 w-4" />
                  {ar ? 'إيقاف التلقائي مؤقتاً' : 'Pause Auto-Sim'}
                </>
              ) : (
                <>
                  <PlayCircle className="h-4 w-4" />
                  {ar ? 'تشغيل التلقائي الورقي' : 'Resume Auto-Sim'}
                </>
              )}
            </button>
          </div>
        </section>

        {feedback && (
          <div
            className={`flex items-center gap-2 rounded-xl border px-4 py-3 text-xs font-semibold ${
              feedback.ok
                ? 'border-emerald-500/35 bg-emerald-500/10 text-emerald-200'
                : 'border-rose-500/35 bg-rose-500/10 text-rose-200'
            }`}
          >
            {feedback.ok ? <CheckCircle2 className="h-4 w-4" /> : <XCircle className="h-4 w-4" />}
            <span>{feedback.text}</span>
          </div>
        )}

        {/* Virtual Wallet Metrics */}
        <section className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-6">
          {[
            { label: ar ? 'الرصيد الكلي الورقي' : 'Virtual Equity', val: fmtUsd(paperStats.totalEquityUsd), cls: 'text-white' },
            { label: ar ? 'السيولة النقدية' : 'Available Cash', val: fmtUsd(paperStats.cashBalanceUsd), cls: 'text-cyan-200' },
            {
              label: ar ? 'صافي الربح / الخسارة' : 'Net Paper P/L',
              val: `${fmtUsd(paperStats.totalPnlUsd)} (${paperStats.totalPnlPct.toFixed(2)}%)`,
              cls: paperStats.totalPnlUsd >= 0 ? 'text-emerald-300' : 'text-rose-300',
            },
            { label: ar ? 'نسبة الفوز' : 'Win Rate', val: `${paperStats.winRatePct.toFixed(1)}% (${paperStats.winsCount}/${paperStats.closedTradesCount})`, cls: 'text-white' },
            { label: ar ? 'الرسوم الافتراضية المدفوعة' : 'Simulated Fees', val: fmtUsd(paperStats.totalFeesPaidUsd), cls: 'text-amber-200' },
            { label: ar ? 'أقصى تراجع' : 'Max Drawdown', val: `${paperStats.maxDrawdownPct.toFixed(2)}%`, cls: 'text-rose-200' },
          ].map((m) => (
            <article key={m.label} className="rounded-xl border border-[#1B2942] bg-[#0B1220] p-4">
              <div className="text-[10px] text-slate-400">{m.label}</div>
              <div className={`mt-2 font-mono text-base font-black ${m.cls}`}>{m.val}</div>
            </article>
          ))}
        </section>

        {/* Risk Caps & Execution Rules Strip + Live Binance Guard Separation */}
        <section className="grid grid-cols-1 gap-4 lg:grid-cols-3">
          <div className="rounded-2xl border border-[#1B2942] bg-[#0B1220] p-4 lg:col-span-2">
            <div className="flex items-center justify-between gap-2">
              <h3 className="flex items-center gap-2 text-sm font-black text-white">
                <ShieldCheck className="h-4 w-4 text-cyan-300" />
                {ar ? 'ضوابط المخاطر والتنفيذ الافتراضي' : 'Virtual Risk & Simulation Guardrails'}
              </h3>
              <span className="font-mono text-[10px] text-slate-400">
                Fee {cfg.feePct}% · MaxOpen {cfg.maxOpenPositions}
              </span>
            </div>
            <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-4">
              <div className="rounded-xl border border-slate-800 bg-[#07101D] p-3">
                <div className="text-[10px] text-slate-500">{ar ? 'حجم الصفقة' : 'Order Size'}</div>
                <div className="mt-1 font-mono text-xs font-bold text-white">${cfg.positionSizeUsd}</div>
              </div>
              <div className="rounded-xl border border-slate-800 bg-[#07101D] p-3">
                <div className="text-[10px] text-slate-500">{ar ? 'سقف الخسارة اليومي' : 'Daily Loss Cap'}</div>
                <div className="mt-1 font-mono text-xs font-bold text-rose-200">${cfg.dailyLossLimitUsd ?? 150}</div>
              </div>
              <div className="rounded-xl border border-slate-800 bg-[#07101D] p-3">
                <div className="text-[10px] text-slate-500">{ar ? 'منع تكرار المراكز' : 'Duplicate Lock'}</div>
                <div className="mt-1 font-mono text-xs font-bold text-emerald-300">
                  {ar ? 'مفعّل (صفقة/عملة)' : 'Active (1/symbol)'}
                </div>
              </div>
              <div className="rounded-xl border border-slate-800 bg-[#07101D] p-3">
                <div className="text-[10px] text-slate-500">{ar ? 'حماية BTC' : 'BTC Guard'}</div>
                <div className="mt-1 font-mono text-xs font-bold text-cyan-200">
                  {cfg.respectBtcGuard !== false ? (ar ? 'ملزم' : 'Enforced') : (ar ? 'معطل' : 'Off')}
                </div>
              </div>
            </div>
          </div>

          {/* Strictly Separated Admin Live Binance Notice */}
          <div className="rounded-2xl border border-amber-500/30 bg-amber-500/5 p-4">
            <div className="flex items-center gap-2 text-xs font-black text-amber-200">
              <AlertTriangle className="h-4 w-4" />
              {ar ? 'عزل التداول الحقيقي (Admin Live Guard)' : 'Live Binance Isolation Guard'}
            </div>
            <p className="mt-2 text-[11px] leading-5 text-amber-100/80">
              {ar
                ? 'لا يتم إرسال أي أمر حقيقي إلى Binance من هذه الواجهة. رصيد وربح التداول الفعلي معزولان كلياً عن المحفظة الورقية.'
                : 'No real-money Binance orders are ever sent from PRO. Live Spot status is tracked independently from Paper equity.'}
            </p>
            <div className="mt-3 flex items-center justify-between text-[10px] text-slate-300">
              <span>{ar ? 'حالة ربط Binance:' : 'Binance API:'}</span>
              <span className="font-mono font-bold">
                {binanceSpotStatus?.configured ? (binanceSpotStatus.testnet ? 'TESTNET' : 'ADMIN CONFIGURED') : 'NOT LINKED'}
              </span>
            </div>
          </div>
        </section>

        {/* Open Paper Positions */}
        <section className="rounded-2xl border border-[#1B2942] bg-[#0B1220] p-4">
          <div className="flex items-center justify-between gap-2">
            <h3 className="flex items-center gap-2 text-sm font-black text-white">
              <Activity className="h-4 w-4 text-emerald-300" />
              {ar ? `المراكز الورقية المفتوحة (${openPositions.length})` : `Open Paper Positions (${openPositions.length})`}
            </h3>
          </div>
          <div className="mt-3 overflow-x-auto">
            <table className="w-full min-w-[780px] text-start text-xs">
              <thead className="bg-[#07101D] text-[10px] text-slate-500">
                <tr>
                  <th className="p-3">{ar ? 'العملة' : 'Symbol'}</th>
                  <th className="p-3">{ar ? 'الدخول' : 'Entry'}</th>
                  <th className="p-3">{ar ? 'الحالي' : 'Current'}</th>
                  <th className="p-3">SL / TP1</th>
                  <th className="p-3">{ar ? 'الربح/الخسارة' : 'Net P/L'}</th>
                  <th className="p-3">{ar ? 'الرسوم' : 'Fees'}</th>
                  <th className="p-3">{ar ? 'الحالة' : 'Status'}</th>
                  <th className="p-3">{ar ? 'تحكم' : 'Action'}</th>
                </tr>
              </thead>
              <tbody>
                {openPositions.map((pos) => (
                  <tr key={pos.id} className="border-t border-slate-800">
                    <td className="p-3 font-mono font-bold text-white">
                      {pos.symbol}
                      <span className="ms-2 text-[10px] text-slate-500">{pos.timeframe}</span>
                    </td>
                    <td className="p-3 font-mono text-slate-300">{fmtPrice(pos.entryPrice)}</td>
                    <td className="p-3 font-mono text-cyan-200">{fmtPrice(pos.currentPrice)}</td>
                    <td className="p-3 font-mono text-[11px] text-slate-400">
                      <span className="text-rose-300">{fmtPrice(pos.currentStopLoss)}</span> /{' '}
                      <span className="text-emerald-300">{fmtPrice(pos.tp1)}</span>
                    </td>
                    <td className={`p-3 font-mono font-bold ${pos.netPnlUsd >= 0 ? 'text-emerald-300' : 'text-rose-300'}`}>
                      {fmtUsd(pos.netPnlUsd)} ({pos.netPnlPct >= 0 ? '+' : ''}
                      {pos.netPnlPct.toFixed(2)}%)
                    </td>
                    <td className="p-3 font-mono text-slate-400">{fmtUsd(pos.feesPaidUsd)}</td>
                    <td className="p-3 text-cyan-200">{pos.status}</td>
                    <td className="p-3">
                      <button
                        type="button"
                        disabled={busySymbol === pos.id}
                        onClick={() => handleClose(pos)}
                        className="rounded-lg border border-rose-500/35 bg-rose-500/15 px-3 py-1 text-[11px] font-semibold text-rose-200 hover:bg-rose-500/25 disabled:opacity-50"
                      >
                        {ar ? 'إغلاق يدوي' : 'Close'}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {openPositions.length === 0 && (
              <div className="p-6 text-center text-xs text-slate-500">
                {ar ? 'لا توجد مراكز ورقية مفتوحة حالياً.' : 'No open paper simulation positions.'}
              </div>
            )}
          </div>
        </section>

        {/* Eligible Grade A/B Opportunities Ready for Paper Simulation */}
        <section className="rounded-2xl border border-[#1B2942] bg-[#0B1220] p-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="flex items-center gap-2 text-sm font-black text-white">
                <Bot className="h-4 w-4 text-cyan-300" />
                {ar
                  ? 'الفرص المؤهلة للمحاكاة مرتبة حسب الأهمية والقوة والربح (الفئة A و B)'
                  : 'Eligible Opportunities Ranked by Importance, Strength & Profit (Grades A & B)'}
              </h3>
              <p className="mt-1 text-[10px] text-slate-400">
                {ar
                  ? 'يتم استبعاد العملات المصنفة C أو REJECT تلقائياً مع توضيح الإشارات والربح المتوقع.'
                  : 'Grade C and REJECT setups are excluded from virtual entry qualification.'}
              </p>
            </div>
            <div className="inline-flex items-center gap-1 rounded-xl border border-[#1B2B45] bg-[#07101D] p-1 text-[11px]">
              {([
                { id: 'importance', ar: 'الأهمية', en: 'Importance' },
                { id: 'profit', ar: 'نسبة الربح %', en: 'Profit %' },
                { id: 'strength', ar: 'القوة والتوافق', en: 'Strength' },
              ] as const).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setSortMode(tab.id)}
                  className={`rounded-lg px-2.5 py-1 font-semibold transition-colors whitespace-nowrap shrink-0 ${
                    sortMode === tab.id
                      ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-400/35'
                      : 'text-slate-400 hover:text-white border border-transparent'
                  }`}
                >
                  {ar ? tab.ar : tab.en}
                </button>
              ))}
            </div>
          </div>
          <div className="mt-3 grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
            {eligibleInsights.map((insight, idx) => {
              const isOpen = openSymbolsSet.has(insight.symbol);
              const expectedTpPct =
                insight.levels.entry > 0 && insight.levels.tp1 > insight.levels.entry
                  ? ((insight.levels.tp1 - insight.levels.entry) / insight.levels.entry) * 100
                  : 0;
              const importanceVal = Math.min(
                100,
                Math.round(
                  insight.compositeScore * 0.55 +
                    Math.min(20, insight.alignedStrategies.length * 4) +
                    Math.min(10, expectedTpPct * 2.5) +
                    (insight.unusualVolume ? 6 : 0) +
                    (insight.grade === 'A' ? 9 : 4)
                )
              );
              const signalsSummary =
                insight.alignedStrategies
                  .slice(0, 3)
                  .map((s) => (ar ? s.nameAr : s.nameEn))
                  .join(' · ') || (ar ? 'توافق إشارات' : 'Aligned');

              return (
                <div key={insight.symbol} className="rounded-xl border border-[#1B2B45] bg-[#07101D] p-3.5 space-y-2.5">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0 space-y-0.5">
                      <div className="flex flex-wrap items-center gap-1.5 font-mono text-sm font-bold text-white">
                        <span className="text-xs text-slate-400">#{idx + 1}</span>
                        <span>{insight.symbol}</span>
                        <span className="text-slate-600" aria-hidden="true">·</span>
                        <span
                          className={`text-xs ${
                            insight.grade === 'A' ? 'text-emerald-300' : 'text-cyan-300'
                          }`}
                        >
                          {ar ? `فئة ${insight.grade}` : `Grade ${insight.grade}`}
                        </span>
                      </div>
                      <div className="text-[11px] font-mono tabular-nums text-slate-400">
                        <span className="text-amber-300 font-semibold">
                          {ar ? 'أهمية' : 'Importance'} {importanceVal}
                        </span>
                        <span aria-hidden="true"> · </span>
                        <span>
                          {ar ? 'توافق' : 'Aligned'} {insight.alignedStrategies.length}
                        </span>
                      </div>
                    </div>
                    <div className="text-end font-mono tabular-nums shrink-0">
                      <div className="text-xs font-bold text-emerald-300">
                        +{expectedTpPct.toFixed(2)}%
                      </div>
                      <div className="text-[10px] text-slate-400">
                        {ar ? 'تقييم' : 'Score'} {insight.compositeScore}
                      </div>
                    </div>
                  </div>
                  <div className="grid grid-cols-3 gap-2 border-y border-slate-800/80 py-2 font-mono tabular-nums text-[11px]">
                    <div>
                      <div className="text-[10px] font-sans text-slate-400">{ar ? 'الدخول' : 'Entry'}</div>
                      <div className="text-slate-200 font-semibold">{fmtPrice(insight.levels.entry)}</div>
                    </div>
                    <div>
                      <div className="text-[10px] font-sans text-slate-400">{ar ? 'خروج الربح TP1' : 'Exit TP1'}</div>
                      <div className="text-emerald-300 font-semibold">{fmtPrice(insight.levels.tp1)}</div>
                    </div>
                    <div className="text-end">
                      <div className="text-[10px] font-sans text-slate-400">{ar ? 'الشراء / R:R' : 'Buy / R:R'}</div>
                      <div className="text-cyan-200 font-semibold">
                        {insight.takerBuyPct.toFixed(0)}% · {insight.levels.rr.toFixed(1)}x
                      </div>
                    </div>
                  </div>
                  <div className="text-[11px] text-sky-300 truncate">{signalsSummary}</div>
                  <div className="flex items-center justify-between gap-2 pt-0.5">
                    <button
                      type="button"
                      onClick={() => onNavigate('/pro/intelligence')}
                      className="text-[11px] text-cyan-300 hover:underline whitespace-nowrap"
                    >
                      {ar ? 'عرض التفاصيل' : 'Inspect'}
                    </button>
                    <button
                      type="button"
                      disabled={isOpen || busySymbol === insight.symbol}
                      onClick={() => handleSimulate(insight)}
                      className="rounded-lg border border-emerald-400/35 bg-emerald-500/15 px-3 py-1.5 text-[11px] font-bold text-emerald-200 hover:bg-emerald-500/25 disabled:cursor-not-allowed disabled:opacity-50 whitespace-nowrap"
                    >
                      {isOpen
                        ? ar ? 'مركز مفتوح مسبقاً' : 'Already Open'
                        : busySymbol === insight.symbol
                          ? ar ? 'جاري التنفيذ...' : 'Executing...'
                          : ar ? 'فتح محاكاة ورقية' : 'Open Paper Trade'}
                    </button>
                  </div>
                </div>
              );
            })}
            {eligibleInsights.length === 0 && (
              <div className="col-span-full rounded-xl border border-dashed border-slate-800 p-6 text-center text-xs text-slate-500">
                {ar ? 'لا توجد عملات مصنفة A أو B في لقطة السوق الحالية.' : 'No Grade A or B opportunities available in current snapshot.'}
              </div>
            )}
          </div>
        </section>

        {/* Append-only Closed Paper History (Preserving All Losses) */}
        <section className="rounded-2xl border border-[#1B2942] bg-[#0B1220] p-4">
          <h3 className="text-sm font-black text-white">
            {ar ? `سجل الصفقات الورقية المغلقة (${closedTrades.length})` : `Append-Only Paper Trade History (${closedTrades.length})`}
          </h3>
          <p className="mt-1 text-[10px] text-slate-500">
            {ar
              ? 'يحتفظ السجل بجميع الصفقات الرابحة والخاسرة دون أي حذف أو تجميل للأرقام.'
              : 'Preserves all winning and losing closed simulations honestly with simulated fees.'}
          </p>
          <div className="mt-3 overflow-x-auto">
            <table className="w-full min-w-[760px] text-start text-xs">
              <thead className="bg-[#07101D] text-[10px] text-slate-500">
                <tr>
                  <th className="p-3">{ar ? 'العملة' : 'Symbol'}</th>
                  <th className="p-3">{ar ? 'الاستراتيجية' : 'Stage'}</th>
                  <th className="p-3">{ar ? 'الدخول / الخروج' : 'Entry / Exit'}</th>
                  <th className="p-3">{ar ? 'الصافي بعد الرسوم' : 'Net P/L'}</th>
                  <th className="p-3">{ar ? 'الحالة النهائية' : 'Exit Status'}</th>
                  <th className="p-3">{ar ? 'تاريخ الإغلاق' : 'Closed At'}</th>
                </tr>
              </thead>
              <tbody>
                {closedTrades.slice(0, 40).map((trade) => (
                  <tr key={trade.id} className="border-t border-slate-800">
                    <td className="p-3 font-mono font-bold text-white">{trade.symbol}</td>
                    <td className="p-3 text-slate-300">{trade.stageAtEntry}</td>
                    <td className="p-3 font-mono text-slate-400">
                      {fmtPrice(trade.entryPrice)} → {fmtPrice(trade.currentPrice)}
                    </td>
                    <td className={`p-3 font-mono font-bold ${trade.netPnlUsd >= 0 ? 'text-emerald-300' : 'text-rose-300'}`}>
                      {fmtUsd(trade.netPnlUsd)} ({trade.netPnlPct >= 0 ? '+' : ''}
                      {trade.netPnlPct.toFixed(2)}%)
                    </td>
                    <td className="p-3 text-slate-300">{trade.status}</td>
                    <td className="p-3 text-slate-500">
                      {new Date(trade.closedAt || trade.updatedAt).toLocaleString(ar ? 'ar-DZ' : 'en-US')}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {closedTrades.length === 0 && (
              <div className="p-6 text-center text-xs text-slate-500">
                {ar ? 'لم تُغلق صفقات ورقية بعد.' : 'No closed paper trades yet.'}
              </div>
            )}
          </div>
        </section>
      </main>
    </div>
  );
};
