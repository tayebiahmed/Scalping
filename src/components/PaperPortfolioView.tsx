import {
  Activity,
  CheckCircle2,
  LineChart,
  Play,
  RotateCcw,
  ShieldAlert,
  TrendingDown,
  TrendingUp,
  Wallet,
  XCircle,
} from 'lucide-react';
import React, { useState } from 'react';
import { isPaperPositionOpen } from '../engine/paperTrading.ts';
import type {
  Language,
  PaperPortfolioConfig,
  PaperPortfolioState,
  PaperPortfolioStats,
  PaperPositionStatus,
  Timeframe,
} from '../engine/types.ts';
import { formatDateTime, formatPrice } from '../utils/format.ts';

interface PaperPortfolioViewProps {
  portfolio: PaperPortfolioState;
  stats: PaperPortfolioStats;
  lang: Language;
  onUpdateConfig: (patch: Partial<PaperPortfolioConfig>) => Promise<void>;
  onClosePosition: (id: string) => Promise<void>;
  onResetPortfolio: (startingBalanceUsd?: number) => Promise<void>;
  onOpenChart: (symbol: string, tf?: Timeframe) => void;
  onGoToRadar: () => void;
}

function getStatusBadge(
  status: PaperPositionStatus,
  isAr: boolean
): { label: string; style: string } {
  switch (status) {
    case 'open':
      return {
        label: isAr ? 'مفتوحة' : 'Open',
        style: 'bg-[#38BDF8]/15 text-[#38BDF8] border-[#38BDF8]/40',
      };
    case 'tp1_partial':
      return {
        label: isAr ? 'حجز 40% TP1 + تأمين' : 'TP1 40% + BE Trail',
        style: 'bg-[#10B981]/15 text-[#34D399] border-[#10B981]/40',
      };
    case 'tp2_partial':
      return {
        label: isAr ? 'حجز 70% TP2' : 'TP2 70% Booked',
        style: 'bg-[#10B981]/25 text-[#10B981] border-[#10B981]/60',
      };
    case 'closed_tp3':
      return {
        label: isAr ? 'هدف كامل TP3' : 'Full TP3 Hit',
        style: 'bg-[#10B981]/20 text-[#10B981] border-[#10B981]/50',
      };
    case 'closed_breakeven':
      return {
        label: isAr ? 'أُغلقت على التعادل' : 'Breakeven Trail Exit',
        style: 'bg-[#F0B90B]/15 text-[#F0B90B] border-[#F0B90B]/40',
      };
    case 'closed_sl':
      return {
        label: isAr ? 'وقف خسارة SL' : 'Stopped (SL)',
        style: 'bg-[#EF4444]/15 text-[#F87171] border-[#EF4444]/40',
      };
    case 'closed_manual':
      return {
        label: isAr ? 'إغلاق يدوي' : 'Manual Close',
        style: 'bg-slate-700/30 text-slate-300 border-slate-600/40',
      };
  }
}

export const PaperPortfolioView: React.FC<PaperPortfolioViewProps> = ({
  portfolio,
  stats,
  lang,
  onUpdateConfig,
  onClosePosition,
  onResetPortfolio,
  onOpenChart,
  onGoToRadar,
}) => {
  const isAr = lang === 'ar';
  const [confirmReset, setConfirmReset] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [amountDraft, setAmountDraft] = useState(portfolio.config.positionSizeUsd ?? 100);
  const [balanceDraft, setBalanceDraft] = useState(portfolio.config.startingBalanceUsd ?? 1000);
  const [feeDraft, setFeeDraft] = useState(portfolio.config.feePct ?? 0.1);
  const [targetDraft, setTargetDraft] = useState(portfolio.config.targetProfitPct ?? 1);
  const [stopDraft, setStopDraft] = useState(portfolio.config.stopLossPct ?? 1.5);
  const [maxOpenDraft, setMaxOpenDraft] = useState(portfolio.config.maxOpenPositions);

  // Keep active trades in their original entry order; newest closed trades appear first.
  const openPositions = portfolio.positions
    .filter((p) => isPaperPositionOpen(p.status))
    .sort((a, b) => a.openedAt - b.openedAt);
  const closedPositions = portfolio.positions
    .filter((p) => !isPaperPositionOpen(p.status))
    .sort((a, b) => (b.closedAt || b.updatedAt) - (a.closedAt || a.updatedAt));

  const handleClose = async (id: string) => {
    setBusyId(id);
    try {
      await onClosePosition(id);
    } finally {
      setBusyId(null);
    }
  };

  const [labSymbol, setLabSymbol] = useState('BTCUSDT');
  const [labTimeframe, setLabTimeframe] = useState('all');
  const [labLoading, setLabLoading] = useState(false);
  const [labError, setLabError] = useState('');
  const [labResult, setLabResult] = useState<any>(null);

  const runStrategyLab = async () => {
    setLabLoading(true);
    setLabError('');
    try {
      const response = await fetch('/api/admin/strategy-lab/run', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'same-origin',
        body: JSON.stringify({ symbol: labSymbol.trim().toUpperCase(), timeframe: labTimeframe, lookbackBars: 1000 }),
      });
      const payload = await response.json();
      if (!response.ok || !payload?.ok) throw new Error(payload?.error || 'تعذر تشغيل الاختبار');
      setLabResult(payload);
    } catch (error) {
      setLabError(error instanceof Error ? error.message : 'تعذر تشغيل الاختبار');
    } finally {
      setLabLoading(false);
    }
  };

  return (
    <div className="space-y-5">
      <section className="rounded-xl border border-[#24344D] bg-[#101B2D] p-4 sm:p-5 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h3 className="text-base font-bold text-white">Strategy Lab · مختبر الاستراتيجيات</h3>
            <p className="mt-1 text-xs text-slate-400">اختبار تاريخي مستقل على فريمات السكالبينج 3m و5m و15m فقط، باستخدام شموع باينانس المغلقة. محاكاة افتراضية فقط.</p>
          </div>
          <span className="rounded-full border border-emerald-500/40 bg-emerald-500/10 px-3 py-1 text-[11px] font-semibold text-emerald-300">محاكاة فقط · Read-only</span>
        </div>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-[1fr_140px_auto]">
          <label className="space-y-1 text-xs text-slate-400">
            <span>العملة</span>
            <input value={labSymbol} onChange={(e) => setLabSymbol(e.target.value.toUpperCase())} maxLength={20} className="w-full rounded-lg border border-[#34445E] bg-[#08111F] px-3 py-2 font-mono text-sm text-white outline-none focus:border-emerald-400" placeholder="BTCUSDT" />
          </label>
          <label className="space-y-1 text-xs text-slate-400">
            <span>الإطار الزمني</span>
            <select value={labTimeframe} onChange={(e) => setLabTimeframe(e.target.value)} className="w-full rounded-lg border border-[#34445E] bg-[#08111F] px-3 py-2 text-sm text-white">
              <option value="all">كل الفريمات</option>
              {['3m','5m','15m'].map((tf) => <option key={tf} value={tf}>{tf}</option>)}
            </select>
          </label>
          <div className="flex items-end">
            <button type="button" onClick={runStrategyLab} disabled={labLoading} className="w-full rounded-lg bg-[#10B981] px-4 py-2.5 text-sm font-bold text-[#06130F] disabled:cursor-wait disabled:opacity-60">
              {labLoading ? 'جارٍ الاختبار...' : 'تشغيل المقارنة'}
            </button>
          </div>
        </div>
        {labError && <p role="alert" className="text-xs text-rose-300">{labError}</p>}
        {labResult && (
          <div className="space-y-4">
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              <div className="rounded-xl border border-[#263A54] bg-[#08111F] p-3">
                <div className="text-[10px] text-slate-500">العملة</div>
                <div className="mt-1 font-mono text-sm font-bold text-white">{labResult.symbol}</div>
              </div>
              <div className="rounded-xl border border-[#263A54] bg-[#08111F] p-3">
                <div className="text-[10px] text-slate-500">الفريمات المختبرة</div>
                <div className="mt-1 text-sm font-bold text-cyan-300">{(labResult.timeframes || []).join(' · ')}</div>
              </div>
              <div className="rounded-xl border border-[#263A54] bg-[#08111F] p-3">
                <div className="text-[10px] text-slate-500">الشموع المغلقة</div>
                <div className="mt-1 font-mono text-sm font-bold text-white">{labResult.barsAnalyzed}</div>
              </div>
              <div className="rounded-xl border border-[#263A54] bg-[#08111F] p-3">
                <div className="text-[10px] text-slate-500">التكاليف لكل جهة</div>
                <div className="mt-1 font-mono text-sm font-bold text-amber-300">رسوم حسب الإعداد + انزلاق محاكاة 0.05% لكل جهة + انزلاق محاكاة 0.05% لكل جهة</div>
              </div>
            </div>
            {labResult.dataIssues?.length > 0 && (
              <div className="rounded-lg border border-amber-500/30 bg-amber-500/5 p-3 text-xs text-amber-200">
                {labResult.dataIssues.map((issue: any) => <div key={issue.timeframe}>{issue.timeframe}: {issue.error}</div>)}
              </div>
            )}
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="text-xs font-bold text-white">مقارنة الاستراتيجيات: الأرباح والخسائر</div>
              <div className="flex gap-1 rounded-lg border border-[#263A54] bg-[#08111F] p-1">
                {['all','3m','5m','15m'].map((tf) => (
                  <button key={tf} type="button" onClick={() => setLabTimeframe(tf)} className={`rounded-md px-2.5 py-1 text-[11px] font-semibold ${labTimeframe === tf ? 'bg-cyan-400 text-[#06111D]' : 'text-slate-400 hover:text-white'}`}>
                    {tf === 'all' ? 'الكل' : tf}
                  </button>
                ))}
              </div>
            </div>
            <div className="grid grid-cols-1 gap-3 xl:grid-cols-2">
              {labResult.runs.filter((run: any) => labTimeframe === 'all' || run.timeframe === labTimeframe).map((run: any) => {
                const winners = (run.winningTrades || []).filter((trade: any) => trade.netReturnPct > 0);
                const losers = (run.losingTrades || []).filter((trade: any) => trade.netReturnPct <= 0);
                return (
                  <article key={run.id} className="overflow-hidden rounded-xl border border-[#2B405D] bg-gradient-to-br from-[#101F34] to-[#08111F] shadow-lg">
                    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#263A54] px-4 py-3">
                      <div>
                        <h4 className="text-sm font-bold text-white">{run.labelAr}</h4>
                        <div className="mt-1 text-[10px] text-slate-400">{run.strategy}</div>
                      </div>
                      <div className="flex items-center gap-2">
                        <span className="rounded-md border border-cyan-400/30 bg-cyan-400/10 px-2.5 py-1 font-mono text-xs font-bold text-cyan-200">{run.timeframe}</span>
                        <span className="rounded-md border border-emerald-400/30 bg-emerald-400/10 px-2 py-1 text-[10px] font-bold text-emerald-200">{run.winningTradesCount ?? winners.length} رابحة</span>
                        <span className="rounded-md border border-rose-400/30 bg-rose-400/10 px-2 py-1 text-[10px] font-bold text-rose-200">{run.losingTradesCount ?? losers.length} خاسرة</span>
                      </div>
                    </div>
                    <div className="grid grid-cols-2 gap-px bg-[#263A54] sm:grid-cols-3 xl:grid-cols-6">
                      <div className="bg-[#0B1728] p-3"><div className="text-[10px] text-slate-500">صافي العائد</div><div className={`mt-1 font-mono text-lg font-bold ${Number(run.summary.netProfitPct ?? run.summary.avgNetMovePct ?? 0) >= 0 ? 'text-emerald-300' : 'text-rose-300'}`}>{Number(run.summary.netProfitPct ?? run.summary.avgNetMovePct ?? 0).toFixed(2)}%</div></div>
                      <div className="bg-[#0B1728] p-3"><div className="text-[10px] text-slate-500">نسبة النجاح</div><div className="mt-1 font-mono text-lg font-bold text-white">{Number(run.summary.winRateAfterFeesPct ?? 0).toFixed(1)}%</div></div>
                      <div className="bg-[#0B1728] p-3"><div className="text-[10px] text-slate-500">إجمالي الصفقات</div><div className="mt-1 font-mono text-lg font-bold text-white">{run.summary.signalCount}</div></div>
                      <div className="bg-[#0B1728] p-3"><div className="text-[10px] text-slate-500">معامل الربح</div><div className="mt-1 font-mono text-lg font-bold text-sky-300">{Number(run.summary.profitFactor ?? 0).toFixed(2)}</div></div>
                      <div className="bg-[#0B1728] p-3"><div className="text-[10px] text-slate-500">التوقع لكل صفقة</div><div className={`mt-1 font-mono text-lg font-bold ${Number(run.summary.expectancyPct ?? 0) >= 0 ? 'text-emerald-300' : 'text-rose-300'}`}>{Number(run.summary.expectancyPct ?? 0).toFixed(2)}%</div></div>
                      <div className="bg-[#0B1728] p-3"><div className="text-[10px] text-slate-500">أقصى تراجع</div><div className="mt-1 font-mono text-lg font-bold text-rose-300">{Number(run.summary.maxDrawdownPct ?? 0).toFixed(2)}%</div></div>
                    </div>
                    <div className="space-y-2 p-3">
                      <div className="flex items-center justify-between text-[10px] text-slate-400">
                        <span>الصفقات الرابحة بعد الرسوم والانزلاق</span>
                        <span>{run.sampleSufficient ? 'عينة أولية ≥ 30' : 'عينة محدودة'}</span>
                      </div>
                      {winners.length === 0 ? (
                        <div className="rounded-lg border border-dashed border-[#34445E] bg-[#08111F]/70 p-4 text-center text-xs text-slate-400">
                          لا توجد صفقات رابحة صافية في هذه العينة التاريخية — لا نخترع نتائج أو نعرض صفقات خاسرة كناجحة.
                        </div>
                      ) : (
                        <div className="space-y-2">
                          {winners.slice(0, 5).map((trade: any, index: number) => (
                            <div key={`${run.id}_${trade.index}`} className="grid grid-cols-[auto_1fr_auto] items-center gap-3 rounded-lg border border-emerald-500/15 bg-[#071A1A] p-2.5">
                              <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-emerald-400/10 text-xs font-bold text-emerald-300">{index + 1}</div>
                              <div className="min-w-0">
                                <div className="truncate text-xs font-semibold text-white">{trade.classification || 'إشارة استراتيجية'}</div>
                                <div className="mt-1 text-[10px] text-slate-500">{new Date(trade.time).toLocaleString('ar-DZ')} · Score {trade.score}</div>
                                <div className="mt-1 font-mono text-[10px] text-slate-400">دخول {Number(trade.entryPrice).toPrecision(7)} ← خروج {Number(trade.exitPrice).toPrecision(7)}</div>
                              </div>
                              <div className="text-end font-mono text-sm font-bold text-emerald-300">+{Number(trade.netReturnPct).toFixed(2)}%</div>
                            </div>
                          ))}
                        </div>
                      )}
                      <div className="mt-4 border-t border-[#263A54] pt-3">
                        <div className="mb-2 flex items-center justify-between text-[10px] text-slate-400">
                          <span>أسوأ الصفقات الخاسرة بعد الرسوم والانزلاق</span>
                          <span>{run.losingTradesCount ?? losers.length} خسارة</span>
                        </div>
                        {losers.length === 0 ? (
                          <div className="rounded-lg border border-dashed border-[#34445E] bg-[#08111F]/70 p-3 text-center text-xs text-slate-500">لا توجد صفقات خاسرة مسجلة في هذه العينة.</div>
                        ) : (
                          <div className="space-y-2">
                            {losers.slice(0, 5).map((trade: any, index: number) => (
                              <div key={`${run.id}_loss_${trade.index}`} className="grid grid-cols-[auto_1fr_auto] items-center gap-3 rounded-lg border border-rose-500/15 bg-[#1A1018] p-2.5">
                                <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-rose-400/10 text-xs font-bold text-rose-300">{index + 1}</div>
                                <div className="min-w-0">
                                  <div className="truncate text-xs font-semibold text-white">{trade.classification || 'إشارة استراتيجية'}</div>
                                  <div className="mt-1 text-[10px] text-slate-500">{new Date(trade.time).toLocaleString('ar-DZ')} · Score {trade.score}</div>
                                  <div className="mt-1 font-mono text-[10px] text-slate-400">دخول {Number(trade.entryPrice).toPrecision(7)} ← خروج {Number(trade.exitPrice).toPrecision(7)}</div>
                                </div>
                                <div className="text-end font-mono text-sm font-bold text-rose-300">{Number(trade.netReturnPct).toFixed(2)}%</div>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
            <p className="rounded-lg border border-amber-500/20 bg-amber-500/5 p-3 text-[11px] leading-5 text-amber-200">{labResult.warningAr}</p>
          </div>
        )}
      </section>
      {/* Header & Strict Virtual Simulation Notice */}
      <section className="bg-[#0B1220] border border-[#1B2942] rounded-xl p-5 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <Wallet className="w-5 h-5 text-[#F0B90B] shrink-0" />
              <h2 className="text-lg font-bold text-white">
                {isAr
                  ? 'محفظة التداول التجريبية الحية (Paper Trading)'
                  : 'Live Virtual Paper Trading Simulator'}
              </h2>
            </div>
            <p className="text-xs text-slate-400">
              {isAr
                ? 'اختبر أداء إشارات رادار ما قبل الانفجار على أسعار باينانس الحية برصيد افتراضي ورسوم 0.1% — مع جني أرباح جزئي تلقائي (40% TP1 + تأمين الدخول، 30% TP2، 30% TP3).'
                : 'Test Pre-Explosion Radar signals against live Binance prices with virtual USDT, 0.1% spot fees, and automated partial exits (40% TP1 + breakeven SL, 30% TP2, 30% TP3).'}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 text-xs">
            <button
              type="button"
              onClick={onGoToRadar}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#F0B90B] hover:bg-[#e5ae06] text-[#060A13] font-bold whitespace-nowrap"
            >
              <Play className="w-3.5 h-3.5" />
              <span>{isAr ? 'اختيار عملة من الرادار' : 'Pick Coin from Radar'}</span>
            </button>

            {!confirmReset ? (
              <button
                type="button"
                onClick={() => setConfirmReset(true)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#060A13] hover:bg-[#162238] border border-[#1E2D47] text-slate-300 whitespace-nowrap"
              >
                <RotateCcw className="w-3.5 h-3.5 text-[#F0B90B]" />
                <span>{isAr ? 'إعادة ضبط المحفظة' : 'Reset Account'}</span>
              </button>
            ) : (
              <div className="flex items-center gap-1.5 bg-[#060A13] border border-[#EF4444]/50 rounded-lg px-2.5 py-1">
                <span className="text-slate-200">{isAr ? 'تأكيد المسح؟' : 'Confirm reset?'}</span>
                <button
                  type="button"
                  onClick={async () => {
                    await onResetPortfolio(portfolio.config.startingBalanceUsd);
                    setConfirmReset(false);
                  }}
                  className="px-2 py-0.5 rounded bg-[#EF4444] text-white font-bold"
                >
                  {isAr ? 'تأكيد' : 'Yes'}
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmReset(false)}
                  className="px-2 py-0.5 rounded bg-[#162238] text-slate-300"
                >
                  {isAr ? 'إلغاء' : 'No'}
                </button>
              </div>
            )}
          </div>
        </div>

        <div className="rounded-lg bg-[#060A13] border border-[#1E2D47] px-3.5 py-2.5 flex items-center gap-2 text-[11px] text-slate-300">
          <ShieldAlert className="w-4 h-4 text-[#F0B90B] shrink-0" />
          <span>
            {isAr
              ? 'هذه المحفظة افتراضية بنسبة 100% للقياس والتحليل فقط — لا يتم إرسال أي أوامر شراء أو بيع حقيقية إلى منصة باينانس.'
              : '100% virtual simulation for signal validation only — zero live exchange orders are ever executed.'}
          </span>
        </div>

        {/* KPI Cards */}
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 2xl:grid-cols-9 gap-3 text-xs">
          <div className="bg-[#060A13] border border-[#1B2942] rounded-lg p-3">
            <div className="text-slate-400">{isAr ? 'إجمالي الرصيد' : 'Total Equity'}</div>
            <div className="font-mono text-lg font-bold text-white tabular-nums mt-0.5">
              ${stats.totalEquityUsd.toFixed(2)}
            </div>
            <div className="text-[10px] text-slate-500 font-mono">
              {isAr ? 'كاش:' : 'Cash:'} ${stats.cashBalanceUsd.toFixed(2)}
            </div>
          </div>

          <div className="bg-[#060A13] border border-[#1B2942] rounded-lg p-3">
            <div className="text-slate-400">{isAr ? 'صافي الربح/الخسارة' : 'Net PnL'}</div>
            <div
              className={`font-mono text-lg font-bold tabular-nums mt-0.5 ${
                stats.totalPnlUsd >= 0 ? 'text-[#10B981]' : 'text-[#EF4444]'
              }`}
            >
              {stats.totalPnlUsd >= 0 ? '+' : ''}${stats.totalPnlUsd.toFixed(2)}
            </div>
            <div
              className={`text-[10px] font-mono font-bold ${
                stats.totalPnlPct >= 0 ? 'text-[#10B981]' : 'text-[#EF4444]'
              }`}
            >
              {stats.totalPnlPct >= 0 ? '+' : ''}
              {stats.totalPnlPct}%
            </div>
          </div>

          <div className="bg-[#060A13] border border-[#1B2942] rounded-lg p-3">
            <div className="text-slate-400">{isAr ? 'معدل النجاح' : 'Win Rate'}</div>
            <div className="font-mono text-lg font-bold text-[#F0B90B] tabular-nums mt-0.5">
              {stats.winRatePct}%
            </div>
            <div className="text-[10px] text-slate-400 font-mono">
              {stats.winsCount}W / {stats.lossesCount}L
            </div>
          </div>

          <div className="bg-[#060A13] border border-[#1B2942] rounded-lg p-3">
            <div className="text-slate-400">{isAr ? 'معامل الربح' : 'Profit Factor'}</div>
            <div className="font-mono text-lg font-bold text-[#38BDF8] tabular-nums mt-0.5">
              {stats.profitFactor === 99 ? '∞' : stats.profitFactor.toFixed(2)}
            </div>
            <div className="text-[10px] text-slate-400 font-mono">
              {isAr ? 'الرسوم:' : 'Fees:'} ${stats.totalFeesPaidUsd.toFixed(2)}
            </div>
          </div>

          <div className="bg-[#060A13] border border-[#1B2942] rounded-lg p-3">
            <div className="text-slate-400">{isAr ? 'إجمالي الرسوم' : 'Total Fees'}</div>
            <div className="font-mono text-lg font-bold text-amber-300 tabular-nums mt-0.5">${stats.totalFeesPaidUsd.toFixed(2)}</div>
            <div className="text-[10px] text-slate-500">{isAr ? 'دخول + خروج' : 'Entry + exit'}</div>
          </div>
          <div className="bg-[#060A13] border border-[#1B2942] rounded-lg p-3">
            <div className="text-slate-400">{isAr ? 'أقصى تراجع' : 'Max Drawdown'}</div>
            <div className="font-mono text-lg font-bold text-[#EF4444] tabular-nums mt-0.5">
              -{stats.maxDrawdownPct}%
            </div>
            <div className="text-[10px] text-slate-500 font-mono">
              {isAr ? 'من رأس المال' : 'Peak-to-trough'}
            </div>
          </div>

          <div className="bg-[#060A13] border border-[#1B2942] rounded-lg p-3">
            <div className="text-slate-400">{isAr ? 'الصفقات' : 'Positions'}</div>
            <div className="font-mono text-lg font-bold text-white tabular-nums mt-0.5">
              {stats.openPositionsCount} / {portfolio.config.maxOpenPositions}
            </div>
            <div className="text-[10px] text-slate-400 font-mono">
              {isAr ? `مغلقة: ${stats.closedTradesCount}` : `Closed: ${stats.closedTradesCount}`}
            </div>
          </div>
        </div>

        {/* Simulation Config Controls */}
        <div className="pt-3 border-t border-[#1B2942] flex flex-wrap items-center justify-between gap-3 text-xs">
          <div className="flex flex-wrap items-center gap-3">
            <label className="flex items-center gap-2 bg-[#060A13] border border-[#1E2D47] rounded-lg px-3 py-1.5">
              <span className="text-slate-400">{isAr ? 'حد الصفقات المفتوحة:' : 'Max Open:'}</span>
              <input
                type="number"
                min={1}
                max={20}
                value={maxOpenDraft}
                onChange={(e) => setMaxOpenDraft(Number(e.target.value))}
                onBlur={() => onUpdateConfig({ maxOpenPositions: Math.min(20, Math.max(1, maxOpenDraft || 5)) })}
                className="w-10 bg-transparent font-mono font-bold text-white outline-hidden"
              />
            </label>
          </div>

          <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-2">
            <label className="rounded-lg bg-[#060A13] border border-[#1E2D47] px-3 py-2 text-xs text-slate-400">
              <span>{isAr ? 'رأس المال عند إعادة الضبط USDT' : 'Virtual balance on reset'}</span>
              <input type="number" min={100} max={1000000} step={50} value={balanceDraft} onChange={(e) => setBalanceDraft(Number(e.target.value))} onBlur={() => onUpdateConfig({ startingBalanceUsd: Math.max(100, Math.min(1000000, balanceDraft || 1000)) })} className="mt-1 w-full bg-transparent font-mono font-bold text-white outline-none" />
            </label>
            <label className="rounded-lg bg-[#060A13] border border-[#1E2D47] px-3 py-2 text-xs text-slate-400">
              <span>{isAr ? 'مبلغ الدخول الآلي USDT' : 'Auto entry amount USDT'}</span>
              <input type="number" min={10} max={100000} value={amountDraft} onChange={(e) => setAmountDraft(Number(e.target.value))} onBlur={() => onUpdateConfig({ positionSizeUsd: Math.max(10, Math.min(100000, amountDraft || 100)) })} className="mt-1 w-full bg-transparent font-mono font-bold text-white outline-none" />
            </label>
            <label className="rounded-lg bg-[#060A13] border border-[#1E2D47] px-3 py-2 text-xs text-slate-400">
              <span>{isAr ? 'رسوم كل جهة %' : 'Fee per side %'}</span>
              <input type="number" min={0} max={1} step={0.01} value={feeDraft} onChange={(e) => setFeeDraft(Number(e.target.value))} onBlur={() => onUpdateConfig({ feePct: Math.max(0, Math.min(1, feeDraft || 0)) })} className="mt-1 w-full bg-transparent font-mono font-bold text-amber-300 outline-none" />
            </label>
            <label className="rounded-lg bg-[#060A13] border border-[#1E2D47] px-3 py-2 text-xs text-slate-400">
              <span>{isAr ? 'هدف الربح %' : 'Profit target %'}</span>
              <input type="number" min={0.1} max={20} step={0.1} value={targetDraft} onChange={(e) => setTargetDraft(Number(e.target.value))} onBlur={() => onUpdateConfig({ targetProfitPct: Math.max(0.1, Math.min(20, targetDraft || 1)) })} className="mt-1 w-full bg-transparent font-mono font-bold text-emerald-300 outline-none" />
            </label>
            <label className="rounded-lg bg-[#060A13] border border-[#1E2D47] px-3 py-2 text-xs text-slate-400">
              <span>{isAr ? 'حد الخسارة %' : 'Stop loss %'}</span>
              <input type="number" min={0.1} max={15} step={0.1} value={stopDraft} onChange={(e) => setStopDraft(Number(e.target.value))} onBlur={() => onUpdateConfig({ stopLossPct: Math.max(0.1, Math.min(15, stopDraft || 1.5)) })} className="mt-1 w-full bg-transparent font-mono font-bold text-rose-300 outline-none" />
            </label>
            <label className="rounded-lg bg-[#060A13] border border-[#1E2D47] px-3 py-2 text-xs text-slate-400 flex items-center gap-2">
              <input type="checkbox" checked={portfolio.config.autoTradingEnabled ?? false} onChange={(e) => onUpdateConfig({ autoTradingEnabled: e.target.checked })} className="accent-emerald-400" />
              <span className="font-bold text-white">{isAr ? 'تشغيل المحاكاة الآلية' : 'Enable auto simulation'}</span>
            </label>
          </div>
          <p className="text-[11px] text-amber-200">{isAr ? 'يفتح النظام محاكاة فقط عند توافق شروط السكالبينج القوية على فريم 3m أو 5m أو 15m، وبعد اجتياز فلاتر الجودة والمخاطر. لا توجد أرباح مضمونة.' : 'Opens virtual scalping simulations only on 3m, 5m, or 15m after strict quality and risk filters. Results are not guaranteed.'}</p>
        </div>
      </section>

      {/* Open Virtual Positions */}
      <section className="bg-[#0B1220] border border-[#1B2942] rounded-xl overflow-hidden">
        <div className="px-4 py-3 border-b border-[#1B2942] flex items-center justify-between">
          <h3 className="text-sm font-bold text-white flex items-center gap-2">
            <Activity className="w-4 h-4 text-[#10B981]" />
            <span>
              {isAr
                ? `الصفقات المفتوحة حالياً (${openPositions.length})`
                : `Active Virtual Positions (${openPositions.length})`}
            </span>
          </h3>
        </div>

        {openPositions.length === 0 ? (
          <div className="p-8 text-center text-xs text-slate-400 space-y-2">
            <div>
              {isAr
                ? 'لا توجد صفقات افتراضية مفتوحة الآن. افتح أي عملة من رادار ما قبل الانفجار بضغطة زر «محاكاة شراء».'
                : 'No open virtual positions. Click "Paper Buy" on any setup in the Pre-Explosion Radar.'}
            </div>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="text-slate-400 border-b border-[#1B2942] bg-[#080E1A]">
                  <th className="py-2.5 px-4 text-start">{isAr ? 'العملة' : 'Pair'}</th>
                  <th className="py-2.5 px-3 text-start">{isAr ? 'الحالة' : 'Status'}</th>
                  <th className="py-2.5 px-3 text-end">{isAr ? 'الدخول' : 'Entry'}</th>
                  <th className="py-2.5 px-3 text-end">{isAr ? 'الحالي' : 'Live'}</th>
                  <th className="py-2.5 px-3 text-end">{isAr ? 'الوقف المتحرك' : 'Stop Loss'}</th>
                  <th className="py-2.5 px-3 text-end">TP1 / TP2 / TP3</th>
                  <th className="py-2.5 px-3 text-end">{isAr ? 'الربح الصافي' : 'Net PnL'}</th>
                  <th className="py-2.5 px-4 text-end">{isAr ? 'إجراء' : 'Action'}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#152036]">
                {openPositions.map((pos) => {
                  const st = getStatusBadge(pos.status, isAr);
                  return (
                    <tr key={pos.id} className="hover:bg-[#101A2E]">
                      <td className="py-3 px-4">
                        <div className="font-mono font-bold text-white">{pos.symbol}</div>
                        <div className="text-[10px] text-slate-400">
                          {pos.stageAtEntry} · {pos.timeframe} · ${pos.initialNotionalUsd.toFixed(0)}
                        </div>
                        <div className="mt-1 text-[10px] text-slate-500">{isAr ? 'بدأت:' : 'Opened:'} {formatDateTime(pos.openedAt, lang)}
                        </div>
                      </td>
                      <td className="py-3 px-3">
                        <span className={`px-2 py-0.5 rounded border text-[11px] font-semibold whitespace-nowrap ${st.style}`}>
                          {st.label}
                        </span>
                      </td>
                      <td className="py-3 px-3 text-end font-mono tabular-nums text-slate-200">
                        ${formatPrice(pos.entryPrice)}
                      </td>
                      <td className="py-3 px-3 text-end font-mono tabular-nums font-bold text-white">
                        ${formatPrice(pos.currentPrice)}
                      </td>
                      <td className="py-3 px-3 text-end font-mono tabular-nums text-[#EF4444]">
                        ${formatPrice(pos.currentStopLoss)}
                      </td>
                      <td className="py-3 px-3 text-end font-mono tabular-nums text-[11px]">
                        <span className={pos.tp1Hit ? 'text-[#10B981] font-bold underline' : 'text-slate-400'}>
                          ${formatPrice(pos.tp1)}
                        </span>{' '}
                        ·{' '}
                        <span className={pos.tp2Hit ? 'text-[#10B981] font-bold underline' : 'text-slate-400'}>
                          ${formatPrice(pos.tp2)}
                        </span>{' '}
                        ·{' '}
                        <span className="text-slate-400">${formatPrice(pos.tp3)}</span>
                      </td>
                      <td
                        className={`py-3 px-3 text-end font-mono tabular-nums font-bold ${
                          pos.netPnlUsd >= 0 ? 'text-[#10B981]' : 'text-[#EF4444]'
                        }`}
                      >
                        <div>
                          {pos.netPnlUsd >= 0 ? '+' : ''}${pos.netPnlUsd.toFixed(2)}
                        </div>
                        <div className="text-[10px]">
                          ({pos.netPnlPct >= 0 ? '+' : ''}
                          {pos.netPnlPct}%)
                        </div>
                      </td>
                      <td className="py-3 px-4 text-end">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => onOpenChart(pos.symbol, pos.timeframe)}
                            className="p-1.5 rounded bg-[#162238] border border-[#283B5E] text-[#38BDF8] hover:bg-[#1E2E4A]"
                            title={isAr ? 'فتح الشارت' : 'Chart'}
                          >
                            <LineChart className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            disabled={busyId === pos.id}
                            onClick={() => handleClose(pos.id)}
                            className="px-2.5 py-1 rounded bg-[#EF4444]/15 hover:bg-[#EF4444]/25 border border-[#EF4444]/40 text-[#F87171] font-semibold whitespace-nowrap"
                          >
                            {isAr ? 'إغلاق الآن' : 'Close'}
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Closed Trade History */}
      {closedPositions.length > 0 && (
        <section className="bg-[#0B1220] border border-[#1B2942] rounded-xl overflow-hidden">
          <div className="px-4 py-3 border-b border-[#1B2942]">
            <h3 className="text-sm font-bold text-white">
              {isAr
                ? `سجل الصفقات المغلقة (${closedPositions.length})`
                : `Closed Virtual Trades (${closedPositions.length})`}
            </h3>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="text-slate-400 border-b border-[#1B2942] bg-[#080E1A]">
                  <th className="py-2.5 px-4 text-start">{isAr ? 'العملة' : 'Pair'}</th>
                  <th className="py-2.5 px-3 text-start">{isAr ? 'سبب الإغلاق' : 'Outcome'}</th>
                  <th className="py-2.5 px-3 text-end">{isAr ? 'سعر الدخول' : 'Entry'}</th>
                  <th className="py-2.5 px-3 text-start">{isAr ? 'الإطار / الاستراتيجية' : 'Frame / Strategy'}</th>
                  <th className="py-2.5 px-3 text-end">{isAr ? 'سعر الإغلاق' : 'Exit'}</th>
                  <th className="py-2.5 px-3 text-end">{isAr ? 'صافي الربح/الخسارة' : 'Realized PnL'}</th>
                  <th className="py-2.5 px-3 text-end">{isAr ? 'الرسوم' : 'Fees'}</th>
                  <th className="py-2.5 px-4 text-end">{isAr ? 'التوقيت' : 'Closed At'}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#152036]">
                {closedPositions.slice(0, 50).map((pos) => {
                  const st = getStatusBadge(pos.status, isAr);
                  const win = pos.netPnlUsd > 0;
                  return (
                    <tr key={pos.id} className="hover:bg-[#101A2E]">
                      <td className="py-2.5 px-4 font-mono font-bold text-white">
                        {pos.symbol}
                      </td>
                      <td className="py-2.5 px-3">
                        <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded border text-[11px] font-semibold ${st.style}`}>
                          {win ? (
                            <CheckCircle2 className="w-3 h-3" />
                          ) : (
                            <XCircle className="w-3 h-3" />
                          )}
                          <span>{st.label}</span>
                        </span>
                      </td>
                      <td className="py-2.5 px-3 text-end font-mono tabular-nums text-slate-300">
                        ${formatPrice(pos.entryPrice)}
                      </td>
                      <td className="py-2.5 px-3 text-start text-slate-400">
                        <span className="font-mono text-cyan-300">{pos.timeframe}</span>
                        <span className="block text-[10px] text-slate-500">{pos.stageAtEntry}</span>
                      </td>
                      <td className="py-2.5 px-3 text-end font-mono tabular-nums text-slate-200">
                        ${formatPrice(pos.currentPrice)}
                      </td>
                      <td
                        className={`py-2.5 px-3 text-end font-mono tabular-nums font-bold ${
                          win ? 'text-[#10B981]' : 'text-[#EF4444]'
                        }`}
                      >
                        <span className="inline-flex items-center gap-1">
                          {win ? (
                            <TrendingUp className="w-3.5 h-3.5" />
                          ) : (
                            <TrendingDown className="w-3.5 h-3.5" />
                          )}
                          <span>
                            {pos.netPnlUsd >= 0 ? '+' : ''}${pos.netPnlUsd.toFixed(2)} (
                            {pos.netPnlPct >= 0 ? '+' : ''}
                            {pos.netPnlPct}%)
                          </span>
                        </span>
                      </td>
                      <td className="py-2.5 px-3 text-end font-mono text-amber-300">
                        ${pos.feesPaidUsd.toFixed(2)}
                      </td>
                      <td className="py-2.5 px-4 text-end text-slate-400 font-mono text-[11px]">
                        {formatDateTime(pos.closedAt || pos.updatedAt, lang)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </div>
  );
};
