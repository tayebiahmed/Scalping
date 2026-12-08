import React, { useMemo, useState } from 'react';
import {
  Activity,
  ArrowLeft,
  BarChart3,
  Bot,
  ChartNoAxesCombined,
  ClipboardList,
  FlaskConical,
  Layers,
  LogOut,
  ShieldCheck,
  Wallet,
} from 'lucide-react';
import { BacktestView } from '../../components/BacktestView.tsx';
import { StrategyTrainingView } from '../../components/StrategyTrainingView.tsx';
import type { PlatformStrategy } from '../../engine/platformTypes.ts';
import type {
  Language,
  PaperTradePosition,
  TrackedOutcomeStats,
  TrackedSignalRecord,
} from '../../engine/types.ts';

type PerformanceTab = 'outcomes' | 'breakdowns' | 'backtest' | 'training' | 'paper';

interface Props {
  lang: Language;
  availableSymbols: string[];
  trackedSignals: TrackedSignalRecord[];
  signalStats: TrackedOutcomeStats;
  paperPositions: PaperTradePosition[];
  platformStrategies?: PlatformStrategy[];
  onNavigate: (path: string) => void;
  onLogout: () => void;
}

const money = (value: number) =>
  Number.isFinite(value)
    ? value.toLocaleString('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 2 })
    : '—';

interface BreakdownRow {
  key: string;
  total: number;
  resolved: number;
  wins: number;
  losses: number;
  winRatePct: number;
  avgPnlPct: number;
}

function summarizeTrackedGroups(
  records: TrackedSignalRecord[],
  keyOf: (r: TrackedSignalRecord) => string
): BreakdownRow[] {
  const groups = new Map<string, TrackedSignalRecord[]>();
  for (const r of records) {
    const k = keyOf(r);
    const list = groups.get(k) || [];
    list.push(r);
    groups.set(k, list);
  }
  return [...groups.entries()]
    .map(([key, items]) => {
      const resolved = items.filter((r) => r.status !== 'active');
      const wins = resolved.filter((r) => r.status !== 'sl_hit');
      const losses = resolved.filter((r) => r.status === 'sl_hit');
      const avgPnlPct =
        items.length > 0
          ? items.reduce((s, r) => s + (Number.isFinite(r.currentPnlPct) ? r.currentPnlPct : 0), 0) / items.length
          : 0;
      return {
        key,
        total: items.length,
        resolved: resolved.length,
        wins: wins.length,
        losses: losses.length,
        winRatePct: resolved.length > 0 ? (wins.length / resolved.length) * 100 : 0,
        avgPnlPct,
      };
    })
    .sort((a, b) => b.total - a.total);
}

export const ProPerformancePage: React.FC<Props> = ({
  lang,
  availableSymbols,
  trackedSignals,
  signalStats,
  paperPositions,
  platformStrategies,
  onNavigate,
  onLogout,
}) => {
  const ar = lang === 'ar';
  const [tab, setTab] = useState<PerformanceTab>('outcomes');
  const recent = useMemo(
    () => [...trackedSignals].sort((a, b) => b.updatedAt - a.updatedAt).slice(0, 30),
    [trackedSignals]
  );
  const recentPaperPositions = useMemo(
    () => [...paperPositions].sort((a, b) => b.updatedAt - a.updatedAt).slice(0, 30),
    [paperPositions]
  );

  const strategyVersionByKey = useMemo(() => {
    const map = new Map<string, string>();
    for (const s of platformStrategies || []) {
      map.set(s.strategyKey, s.version || '1.0.0');
    }
    return map;
  }, [platformStrategies]);

  const byStrategy = useMemo(
    () => summarizeTrackedGroups(trackedSignals, (r) => r.strategy),
    [trackedSignals]
  );
  const byTimeframe = useMemo(
    () => summarizeTrackedGroups(trackedSignals, (r) => r.timeframe),
    [trackedSignals]
  );
  const byGrade = useMemo(
    () =>
      summarizeTrackedGroups(trackedSignals, (r) => {
        if (r.score >= 78) return 'A (Score ≥ 78)';
        if (r.score >= 62) return 'B (Score 62-77)';
        return 'C (< 62)';
      }),
    [trackedSignals]
  );
  const byVersion = useMemo(
    () =>
      summarizeTrackedGroups(
        trackedSignals,
        (r) => `${r.strategy} · v${strategyVersionByKey.get(r.strategy) || '1.0.0'}`
      ),
    [trackedSignals, strategyVersionByKey]
  );

  const paperSummary = useMemo(() => {
    const closed = paperPositions.filter((position) => !['open', 'tp1_partial', 'tp2_partial'].includes(position.status));
    const wins = closed.filter((position) => position.netPnlUsd > 0);
    const grossProfit = wins.reduce((sum, position) => sum + position.netPnlUsd, 0);
    const grossLoss = Math.abs(
      closed.filter((position) => position.netPnlUsd < 0).reduce((sum, position) => sum + position.netPnlUsd, 0)
    );
    return {
      openPositions: paperPositions.filter((position) => ['open', 'tp1_partial', 'tp2_partial'].includes(position.status)).length,
      closedTrades: closed.length,
      totalPnlUsd: paperPositions.reduce((sum, position) => sum + position.netPnlUsd, 0),
      winRatePct: closed.length ? (wins.length / closed.length) * 100 : 0,
      profitFactor: grossLoss > 0 ? grossProfit / grossLoss : grossProfit > 0 ? 99 : 0,
    };
  }, [paperPositions]);

  const tabs: Array<{ id: PerformanceTab; label: string; icon: React.ComponentType<{ className?: string }> }> = [
    { id: 'outcomes', label: ar ? 'سجل الإشارات' : 'Signal outcomes', icon: ClipboardList },
    { id: 'breakdowns', label: ar ? 'التفصيل حسب الاستراتيجية والإصدار والفئة' : 'Strategy / Version / Grade', icon: Layers },
    { id: 'backtest', label: ar ? 'الاختبار التاريخي' : 'Historical backtest', icon: BarChart3 },
    { id: 'training', label: ar ? 'مركز التدريب' : 'Strategy training', icon: FlaskConical },
    { id: 'paper', label: ar ? 'أداء المحاكاة' : 'Paper performance', icon: Wallet },
  ];

  const metric = (label: string, value: string | number, icon: React.ReactNode) => (
    <article className="rounded-xl border border-[#1B2942] bg-[#0B1220] p-4">
      <div className="flex items-center gap-2 text-[10px] text-slate-400">
        {icon}
        {label}
      </div>
      <div className="mt-2 text-xl font-black text-white">{value}</div>
    </article>
  );

  const statusLabel = (status: TrackedSignalRecord['status']) =>
    ({
      active: ar ? 'قيد المتابعة' : 'Active',
      tp1_hit: 'TP1',
      tp2_hit: 'TP2',
      tp3_hit: 'TP3',
      sl_hit: ar ? 'وقف مسجل' : 'Stop recorded',
    })[status];

  const renderBreakdownTable = (title: string, rows: BreakdownRow[]) => (
    <div className="rounded-2xl border border-[#1B2942] bg-[#0B1220] p-4">
      <h4 className="text-xs font-black text-cyan-200">{title}</h4>
      <div className="mt-3 overflow-x-auto">
        <table className="w-full min-w-[420px] text-start text-xs">
          <thead className="bg-[#07101D] text-[10px] text-slate-500">
            <tr>
              <th className="p-2.5">{ar ? 'الفئة' : 'Bucket'}</th>
              <th className="p-2.5">{ar ? 'الإجمالي' : 'Total'}</th>
              <th className="p-2.5">{ar ? 'ربح / خسارة' : 'Win / Loss'}</th>
              <th className="p-2.5">{ar ? 'النجاح' : 'Win %'}</th>
              <th className="p-2.5">{ar ? 'متوسط العائد' : 'Avg P/L %'}</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.key} className="border-t border-slate-800">
                <td className="p-2.5 font-mono font-bold text-white">{r.key}</td>
                <td className="p-2.5 font-mono text-slate-300">{r.total}</td>
                <td className="p-2.5 font-mono">
                  <span className="text-emerald-300">{r.wins}W</span> / <span className="text-rose-300">{r.losses}L</span>
                </td>
                <td className="p-2.5 font-mono text-cyan-200">{r.winRatePct.toFixed(1)}%</td>
                <td className={`p-2.5 font-mono ${r.avgPnlPct >= 0 ? 'text-emerald-300' : 'text-rose-300'}`}>
                  {r.avgPnlPct >= 0 ? '+' : ''}
                  {r.avgPnlPct.toFixed(2)}%
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {rows.length === 0 && (
          <div className="p-4 text-center text-[11px] text-slate-500">
            {ar ? 'لا توجد سجلات كافية لهذه المجموعة بعد.' : 'No records in this bucket yet.'}
          </div>
        )}
      </div>
    </div>
  );

  return (
    <div dir={ar ? 'rtl' : 'ltr'} className="min-h-screen bg-[#060A13] text-slate-100">
      <header className="sticky top-0 z-20 flex flex-wrap items-center justify-between gap-3 border-b border-[#1B2942] bg-[#080E1A]/95 px-4 py-3 backdrop-blur">
        <div className="flex items-center gap-3">
          <div className="rounded-xl border border-cyan-400/20 bg-cyan-400/10 p-2 text-cyan-200">
            <ChartNoAxesCombined className="h-5 w-5" />
          </div>
          <div>
            <h1 className="font-black">
              ScalpingDZ <span className="text-cyan-300">Pro</span>
            </h1>
            <p className="text-[10px] text-slate-500">{ar ? 'النتائج والأداء والتقييم المتعدد' : 'Results, Performance & Multi-Dimension Breakdown'}</p>
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          <button onClick={() => onNavigate('/pro')} className="rounded-lg border border-slate-700 px-3 py-2 text-xs">
            <ArrowLeft className="inline h-3 w-3" /> {ar ? 'لوحة القيادة' : 'Command Center'}
          </button>
          <button onClick={() => onNavigate('/pro/paper')} className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-200">
            {ar ? 'التداول الورقي' : 'Paper Auto'}
          </button>
          <button onClick={() => onNavigate('/pro/strategies')} className="rounded-lg border border-slate-700 px-3 py-2 text-xs">
            {ar ? 'الاستراتيجيات' : 'Strategies'}
          </button>
          <button onClick={() => onNavigate('/pro/system')} className="rounded-lg border border-slate-700 px-3 py-2 text-xs">
            {ar ? 'النظام' : 'System'}
          </button>
          <button onClick={onLogout} aria-label={ar ? 'تسجيل الخروج' : 'Sign out'} className="rounded-lg border border-slate-700 p-2">
            <LogOut className="h-4 w-4" />
          </button>
        </div>
      </header>

      <main className="mx-auto max-w-[1650px] space-y-5 p-4 sm:p-6">
        <section className="rounded-3xl border border-cyan-400/15 bg-gradient-to-br from-[#10243B] via-[#0B1628] to-[#0B1220] p-5">
          <div className="text-[10px] font-bold tracking-wide text-cyan-200">{ar ? 'الباب السادس · النتائج والأداء' : 'SECTION 06 · RESULTS & PERFORMANCE'}</div>
          <h2 className="mt-2 text-2xl font-black">{ar ? 'مركز الأداء والقياس الشفاف' : 'Transparent Performance & Attribution Center'}</h2>
          <p className="mt-2 max-w-4xl text-xs leading-6 text-slate-400">
            {ar
              ? 'يعرض سجل الإشارات، التفصيل حسب الاستراتيجية والإطار الزمني والفئة (A/B/C) والإصدار، والاختبار التاريخي، والمحاكاة الورقية مع الاحتفاظ بجميع الصفقات الخاسرة.'
              : 'Tracks signal outcomes, strategy/timeframe/grade/version breakdowns, historical backtests, and paper simulation — preserving every loss transparently.'}
          </p>
        </section>

        <section className="grid grid-cols-2 gap-3 xl:grid-cols-4">
          {metric(ar ? 'الإشارات المسجلة' : 'Tracked signals', signalStats.totalTracked, <ClipboardList className="h-4 w-4 text-cyan-300" />)}
          {metric(ar ? 'إشارات نشطة' : 'Active signals', signalStats.activeCount, <Activity className="h-4 w-4 text-cyan-300" />)}
          {metric(ar ? 'نسبة نجاح السجل' : 'Tracked win rate', signalStats.overallWinRatePct.toFixed(1) + '%', <ShieldCheck className="h-4 w-4 text-cyan-300" />)}
          {metric(ar ? 'مراكز ورقية مفتوحة' : 'Open paper positions', paperSummary.openPositions, <Wallet className="h-4 w-4 text-cyan-300" />)}
        </section>

        <nav className="flex flex-wrap gap-2 rounded-2xl border border-[#1B2942] bg-[#0B1220] p-2" aria-label={ar ? 'أقسام الأداء' : 'Performance sections'}>
          {tabs.map((item) => {
            const Icon = item.icon;
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                onClick={() => setTab(item.id)}
                className={
                  'inline-flex items-center gap-2 rounded-xl px-4 py-3 text-xs font-bold ' +
                  (active ? 'border border-cyan-300/30 bg-cyan-300/10 text-cyan-100' : 'text-slate-400 hover:bg-slate-800/70 hover:text-white')
                }
              >
                <Icon className="h-4 w-4" />
                {item.label}
              </button>
            );
          })}
        </nav>

        {tab === 'breakdowns' ? (
          <section className="grid grid-cols-1 gap-4 xl:grid-cols-2">
            {renderBreakdownTable(ar ? 'الأداء حسب الاستراتيجية' : 'Breakdown by Strategy', byStrategy)}
            {renderBreakdownTable(ar ? 'الأداء حسب الإطار الزمني' : 'Breakdown by Timeframe', byTimeframe)}
            {renderBreakdownTable(ar ? 'الأداء حسب التصنيف (A / B / C)' : 'Breakdown by Opportunity Grade', byGrade)}
            {renderBreakdownTable(ar ? 'الأداء حسب إصدار الاستراتيجية' : 'Breakdown by Strategy Version', byVersion)}
          </section>
        ) : null}

        {tab === 'outcomes' ? (
          <section className="space-y-3">
            <div>
              <h3 className="text-sm font-black">{ar ? 'سجل النتائج المتتبعة' : 'Tracked signal history'}</h3>
              <p className="mt-1 text-[10px] text-slate-500">
                {ar ? 'يحتفظ بجميع الإشارات والنتائج الرابحة والخاسرة كما حدثت فعلياً.' : 'Preserves all winning and losing tracked outcomes exactly as recorded.'}
              </p>
            </div>
            <div className="overflow-x-auto rounded-2xl border border-[#1B2942] bg-[#0B1220]">
              <table className="w-full min-w-[760px] text-start text-xs">
                <thead className="bg-[#07101D] text-[10px] text-slate-500">
                  <tr>
                    <th className="p-3">{ar ? 'الرمز' : 'Symbol'}</th>
                    <th className="p-3">{ar ? 'الاستراتيجية' : 'Strategy'}</th>
                    <th className="p-3">{ar ? 'الإطار' : 'Timeframe'}</th>
                    <th className="p-3">{ar ? 'المصدر' : 'Source'}</th>
                    <th className="p-3">{ar ? 'الحالة' : 'Status'}</th>
                    <th className="p-3">{ar ? 'الأداء الحالي' : 'Current P/L'}</th>
                    <th className="p-3">{ar ? 'آخر تحديث' : 'Updated'}</th>
                  </tr>
                </thead>
                <tbody>
                  {recent.map((item) => (
                    <tr key={item.id} className="border-t border-slate-800">
                      <td className="p-3 font-mono font-bold text-white">{item.symbol}</td>
                      <td className="p-3 text-slate-300">{item.strategy}</td>
                      <td className="p-3 text-slate-400">{item.timeframe}</td>
                      <td className="p-3 text-slate-400">{item.source}</td>
                      <td className="p-3 text-cyan-200">{statusLabel(item.status)}</td>
                      <td className={'p-3 font-mono ' + (item.currentPnlPct >= 0 ? 'text-emerald-300' : 'text-rose-300')}>
                        {item.currentPnlPct.toFixed(2)}%
                      </td>
                      <td className="p-3 text-slate-500">{new Date(item.updatedAt).toLocaleString(ar ? 'ar-DZ' : 'en-US')}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {recent.length === 0 ? (
                <div className="p-8 text-center text-xs text-slate-500">{ar ? 'لا توجد نتائج مسجلة بعد.' : 'No tracked outcomes yet.'}</div>
              ) : null}
            </div>
          </section>
        ) : null}

        {tab === 'backtest' ? (
          <section className="rounded-2xl border border-[#1B2942] bg-[#0B1220] p-3 sm:p-5">
            <div className="mb-3 flex items-center gap-2 text-xs font-bold text-cyan-200">
              <BarChart3 className="h-4 w-4" />
              {ar ? 'اختبارات تاريخية مستقلة' : 'Independent historical backtests'}
            </div>
            <BacktestView availableSymbols={availableSymbols} lang={lang} />
          </section>
        ) : null}

        {tab === 'training' ? (
          <section className="rounded-2xl border border-[#1B2942] bg-[#0B1220] p-3 sm:p-5">
            <div className="mb-3 flex items-center gap-2 text-xs font-bold text-cyan-200">
              <FlaskConical className="h-4 w-4" />
              {ar ? 'مركز تدريب الاستراتيجيات' : 'Strategy training'}
            </div>
            <StrategyTrainingView lang={lang} readOnly />
          </section>
        ) : null}

        {tab === 'paper' ? (
          <section className="space-y-3">
            <div>
              <h3 className="text-sm font-black">{ar ? 'أداء المحاكاة الورقية' : 'Paper simulation performance'}</h3>
              <p className="mt-1 text-[10px] text-slate-500">
                {ar ? 'أرقام المحاكاة فقط، لا تمثل تداولاً حقيقياً.' : 'Simulation metrics only; isolated from live real-money execution.'}
              </p>
            </div>
            <div className="grid grid-cols-2 gap-3 xl:grid-cols-5">
              {metric(ar ? 'مراكز مفتوحة' : 'Open positions', paperSummary.openPositions, <Wallet className="h-4 w-4 text-cyan-300" />)}
              {metric(ar ? 'عمليات مغلقة' : 'Closed trades', paperSummary.closedTrades, <ClipboardList className="h-4 w-4 text-cyan-300" />)}
              {metric(ar ? 'الربح/الخسارة الورقي' : 'Paper P/L', money(paperSummary.totalPnlUsd), <ChartNoAxesCombined className="h-4 w-4 text-cyan-300" />)}
              {metric(ar ? 'نسبة الفوز الورقية' : 'Paper win rate', paperSummary.winRatePct.toFixed(1) + '%', <ShieldCheck className="h-4 w-4 text-cyan-300" />)}
              {metric(
                ar ? 'عامل الربح الورقي' : 'Paper profit factor',
                Number.isFinite(paperSummary.profitFactor) ? paperSummary.profitFactor.toFixed(2) : '—',
                <Bot className="h-4 w-4 text-cyan-300" />
              )}
            </div>
            <div className="overflow-x-auto rounded-2xl border border-[#1B2942] bg-[#0B1220]">
              <table className="w-full min-w-[720px] text-start text-xs">
                <thead className="bg-[#07101D] text-[10px] text-slate-500">
                  <tr>
                    <th className="p-3">{ar ? 'العملة' : 'Symbol'}</th>
                    <th className="p-3">{ar ? 'الإطار' : 'Timeframe'}</th>
                    <th className="p-3">{ar ? 'سعر الدخول' : 'Entry'}</th>
                    <th className="p-3">{ar ? 'السعر الحالي/الأخير' : 'Current / last price'}</th>
                    <th className="p-3">{ar ? 'الربح/الخسارة' : 'P/L'}</th>
                    <th className="p-3">{ar ? 'الحالة' : 'Status'}</th>
                    <th className="p-3">{ar ? 'تاريخ الفتح' : 'Opened'}</th>
                  </tr>
                </thead>
                <tbody>
                  {recentPaperPositions.map((position) => (
                    <tr key={position.id} className="border-t border-slate-800">
                      <td className="p-3 font-mono font-bold text-white">{position.symbol}</td>
                      <td className="p-3 text-slate-400">{position.timeframe}</td>
                      <td className="p-3 font-mono text-slate-300">{money(position.entryPrice)}</td>
                      <td className="p-3 font-mono text-slate-300">{money(position.currentPrice)}</td>
                      <td className={'p-3 font-mono ' + (position.netPnlUsd >= 0 ? 'text-emerald-300' : 'text-rose-300')}>
                        {money(position.netPnlUsd)} ({position.netPnlPct.toFixed(2)}%)
                      </td>
                      <td className="p-3 text-cyan-200">{position.status}</td>
                      <td className="p-3 text-slate-500">{new Date(position.openedAt).toLocaleString(ar ? 'ar-DZ' : 'en-US')}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {recentPaperPositions.length === 0 ? (
                <div className="p-8 text-center text-xs text-slate-500">
                  {ar ? 'لا توجد مراكز محاكاة ورقية مسجلة حالياً.' : 'No paper simulation positions recorded yet.'}
                </div>
              ) : null}
            </div>
          </section>
        ) : null}
      </main>
    </div>
  );
};
