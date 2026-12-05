import {
  CheckCircle2,
  LineChart,
  RefreshCw,
  Send,
  ShieldAlert,
  Sparkles,
  Target,
  Trash2,
} from 'lucide-react';
import React, { useMemo, useState } from 'react';
import { buildCalibrationFromTrackedOutcomes } from '../engine/calibration.ts';
import type {
  Language,
  Timeframe,
  TrackedOutcomeStats,
  TrackedSignalRecord,
  TrackedSignalStatus,
} from '../engine/types.ts';
import { formatDateTime, formatPct, formatPrice } from '../utils/format.ts';

interface OutcomesViewProps {
  outcomes: TrackedSignalRecord[];
  stats: TrackedOutcomeStats;
  lang: Language;
  onRefresh: () => void;
  onClearHistory: () => Promise<void>;
  onOpenChart: (symbol: string, tf?: Timeframe) => void;
  onOpenAnalyst: (symbol: string, tf?: Timeframe) => void;
  readOnly?: boolean;
}

export const OutcomesView: React.FC<OutcomesViewProps> = ({
  outcomes,
  stats,
  lang,
  onRefresh,
  onClearHistory,
  onOpenChart,
  onOpenAnalyst,
  readOnly = false,
}) => {
  const isAr = lang === 'ar';
  const [sourceFilter, setSourceFilter] = useState<'all' | 'telegram' | 'scanner'>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'wins' | 'tp3' | 'sl'>('all');
  const [search, setSearch] = useState('');
  const [clearing, setClearing] = useState(false);

  const filtered = useMemo(() => {
    const q = search.trim().toUpperCase();
    return outcomes.filter((r) => {
      if (q && !r.symbol.includes(q)) return false;
      if (sourceFilter !== 'all' && r.source !== sourceFilter) return false;
      if (statusFilter === 'active' && Boolean(r.closedAt)) return false;
      if (
        statusFilter === 'wins' &&
        r.status !== 'tp1_hit' &&
        r.status !== 'tp2_hit' &&
        r.status !== 'tp3_hit' &&
        !r.tp1HitAt
      ) {
        return false;
      }
      if (statusFilter === 'tp3' && r.status !== 'tp3_hit' && !r.tp3HitAt) {
        return false;
      }
      if (statusFilter === 'sl' && r.status !== 'sl_hit') return false;
      return true;
    });
  }, [outcomes, sourceFilter, statusFilter, search]);

  const statusBadge = (status: TrackedSignalStatus) => {
    switch (status) {
      case 'tp3_hit':
        return {
          cls: 'text-[#10B981] bg-[#10B981]/15 border-[#10B981]/40',
          label: isAr ? 'تحقق الهدف الثالث TP3' : 'TP3 Complete',
        };
      case 'tp2_hit':
        return {
          cls: 'text-[#06B6D4] bg-[#06B6D4]/15 border-[#06B6D4]/40',
          label: isAr ? 'تحقق الهدف الثاني TP2' : 'TP2 Hit',
        };
      case 'tp1_hit':
        return {
          cls: 'text-[#34D399] bg-[#34D399]/15 border-[#34D399]/40',
          label: isAr ? 'تحقق الهدف الأول TP1' : 'TP1 Hit',
        };
      case 'sl_hit':
        return {
          cls: 'text-[#EF4444] bg-[#EF4444]/15 border-[#EF4444]/40',
          label: isAr ? 'ملامسة الوقف SL' : 'Stop-Loss Hit',
        };
      default:
        return {
          cls: 'text-[#F0B90B] bg-[#F0B90B]/15 border-[#F0B90B]/40',
          label: isAr ? 'قيد المراقبة الحية' : 'Active Tracking',
        };
    }
  };

  const handleClear = async () => {
    setClearing(true);
    try {
      await onClearHistory();
    } finally {
      setClearing(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* Header Banner */}
      <section className="bg-[#0B1220] border border-[#1B2942] rounded-xl p-5 flex flex-wrap items-center justify-between gap-4">
        <div className="space-y-1 min-w-0">
          <div className="flex items-center gap-2 text-white font-bold text-base">
            <Target className="w-5 h-5 text-[#10B981] shrink-0" />
            <span>
              {isAr
                ? 'أداء الأهداف ونسبة النجاح المباشرة (التطبيق + تيليجرام)'
                : 'Live Signal Outcomes & Target Win Rate (App + Telegram)'}
            </span>
          </div>
          <p className="text-xs text-slate-400">
            {isAr
              ? 'متابعة حية على الأسعار الفورية لجميع صفقات الماسح وتنبيهات تيليجرام عبر TP1 و TP2 و TP3 ووقف الخسارة SL، مع إرسال رد آلي في تيليجرام عند تحقق كل هدف.'
              : 'Real-time live tick verification of every scanned & Telegram signal across TP1, TP2, TP3, and SL with automatic Telegram reply updates on milestone hits.'}
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={onRefresh}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-[#162238] hover:bg-[#1E2E4A] border border-[#283B5E] text-xs font-semibold text-white whitespace-nowrap shrink-0"
          >
            <RefreshCw className="w-3.5 h-3.5 text-[#3B82F6]" />
            <span>{isAr ? 'تحديث الأداء' : 'Refresh'}</span>
          </button>
          {!readOnly && outcomes.length > 0 && (
            <button
              type="button"
              disabled={clearing}
              onClick={handleClear}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-[#060A13] hover:bg-[#19121B] border border-[#2B1F2A] text-xs font-semibold text-[#EF4444] whitespace-nowrap shrink-0 disabled:opacity-50"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>{isAr ? 'تصفير السجل' : 'Reset'}</span>
            </button>
          )}
        </div>
      </section>

      {/* Primary KPI Strip */}
      <section className="grid grid-cols-2 lg:grid-cols-5 gap-3">
        <div className="bg-[#0B1220] border border-[#1B2942] rounded-xl p-4 space-y-1">
          <div className="text-xs text-slate-400">
            {isAr ? 'نسبة تحقيق أهداف التطبيق' : 'Overall App Win Rate'}
          </div>
          <div
            className={`text-2xl font-bold font-mono tabular-nums ${
              stats.overallWinRatePct >= 60
                ? 'text-[#10B981]'
                : stats.overallWinRatePct >= 45
                  ? 'text-[#F0B90B]'
                  : 'text-white'
            }`}
          >
            {stats.resolvedCount > 0 ? `${stats.overallWinRatePct}%` : '—'}
          </div>
          <div className="text-[11px] text-slate-500 font-mono tabular-nums">
            {isAr
              ? `${stats.tp1ReachedCount} ناجحة من ${stats.resolvedCount} محسومة`
              : `${stats.tp1ReachedCount} wins / ${stats.resolvedCount} resolved`}
          </div>
        </div>

        <div className="bg-[#0B1220] border border-[#1B2942] rounded-xl p-4 space-y-1">
          <div className="text-xs text-slate-400 flex items-center gap-1.5">
            <Send className="w-3.5 h-3.5 text-[#38BDF8] shrink-0" />
            <span className="truncate">
              {isAr ? 'نسبة نجاح تيليجرام' : 'Telegram Win Rate'}
            </span>
          </div>
          <div className="text-2xl font-bold font-mono tabular-nums text-[#38BDF8]">
            {stats.telegramCount > 0 ? `${stats.telegramWinRatePct}%` : '—'}
          </div>
          <div className="text-[11px] text-slate-500 font-mono tabular-nums">
            {isAr
              ? `${stats.telegramCount} إشارة مرسلة لتيليجرام`
              : `${stats.telegramCount} Telegram signals`}
          </div>
        </div>

        <div className="bg-[#0B1220] border border-[#1B2942] rounded-xl p-4 space-y-1">
          <div className="text-xs text-slate-400">
            {isAr ? 'تفصيل الأهداف (TP1 / TP2 / TP3)' : 'Targets Reached'}
          </div>
          <div className="text-xl font-bold font-mono tabular-nums text-[#10B981]">
            {stats.tp1ReachedCount} / {stats.tp2ReachedCount} / {stats.tp3ReachedCount}
          </div>
          <div className="text-[11px] text-[#EF4444] font-mono tabular-nums">
            {isAr ? `وقف خسارة SL: ${stats.slHitCount}` : `SL Hit: ${stats.slHitCount}`}
          </div>
        </div>

        <div className="bg-[#0B1220] border border-[#1B2942] rounded-xl p-4 space-y-1">
          <div className="text-xs text-slate-400">
            {isAr ? 'متوسط أقصى صعود مسجل' : 'Avg Max Gain'}
          </div>
          <div className="text-2xl font-bold font-mono tabular-nums text-[#10B981]">
            {stats.totalTracked > 0 ? formatPct(stats.avgMaxGainPct) : '—'}
          </div>
          <div className="text-[11px] text-slate-500 font-mono tabular-nums">
            {isAr
              ? `متوسط الأداء الحالي: ${formatPct(stats.avgCurrentPnlPct)}`
              : `Avg Live PnL: ${formatPct(stats.avgCurrentPnlPct)}`}
          </div>
        </div>

        <div className="bg-[#0B1220] border border-[#1B2942] rounded-xl p-4 space-y-1 col-span-2 lg:col-span-1">
          <div className="text-xs text-slate-400">
            {isAr ? 'العملات تحت المتابعة' : 'Monitored Coins'}
          </div>
          <div className="text-2xl font-bold font-mono tabular-nums text-[#F0B90B]">
            {stats.totalTracked}
          </div>
          <div className="text-[11px] text-slate-500 font-mono tabular-nums">
            {isAr
              ? `نشطة الآن: ${stats.activeCount}`
              : `Open now: ${stats.activeCount}`}
          </div>
        </div>
      </section>

      {/* Target Funnel Visualization */}
      {stats.totalTracked > 0 && (
        <section className="bg-[#0B1220] border border-[#1B2942] rounded-xl p-4 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="font-bold text-white">
              {isAr
                ? 'توزيع تحقق الأهداف على إجمالي الصفقات المتتبعة'
                : 'Target Milestone Distribution'}
            </span>
            <span className="font-mono tabular-nums text-slate-400">
              TP1 {Math.round((stats.tp1ReachedCount / stats.totalTracked) * 100)}% · TP2{' '}
              {Math.round((stats.tp2ReachedCount / stats.totalTracked) * 100)}% · TP3{' '}
              {Math.round((stats.tp3ReachedCount / stats.totalTracked) * 100)}% · SL{' '}
              {Math.round((stats.slHitCount / stats.totalTracked) * 100)}%
            </span>
          </div>
          <div className="h-2.5 w-full rounded-full bg-[#060A13] border border-[#1B2942] overflow-hidden flex">
            {stats.tp3ReachedCount > 0 && (
              <div
                className="h-full bg-[#10B981]"
                style={{ width: `${(stats.tp3ReachedCount / stats.totalTracked) * 100}%` }}
                title="TP3"
              />
            )}
            {stats.tp2ReachedCount - stats.tp3ReachedCount > 0 && (
              <div
                className="h-full bg-[#06B6D4]"
                style={{
                  width: `${
                    ((stats.tp2ReachedCount - stats.tp3ReachedCount) / stats.totalTracked) *
                    100
                  }%`,
                }}
                title="TP2"
              />
            )}
            {stats.tp1ReachedCount - stats.tp2ReachedCount > 0 && (
              <div
                className="h-full bg-[#34D399]"
                style={{
                  width: `${
                    ((stats.tp1ReachedCount - stats.tp2ReachedCount) / stats.totalTracked) *
                    100
                  }%`,
                }}
                title="TP1"
              />
            )}
            {stats.slHitCount > 0 && (
              <div
                className="h-full bg-[#EF4444]"
                style={{ width: `${(stats.slHitCount / stats.totalTracked) * 100}%` }}
                title="SL"
              />
            )}
          </div>

          {/* Empirical Reliability Calibration Strip */}
          {(() => {
            const cal = buildCalibrationFromTrackedOutcomes(outcomes);
            return (
              <div className="pt-3 border-t border-[#172236] space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <span className="font-bold text-slate-200">
                    {isAr
                      ? 'المعايرة التجريبية حسب شرائح النقاط (Wilson 95% CI)'
                      : 'Empirical Reliability Calibration by Score Bucket (95% Wilson CI)'}
                  </span>
                  <span className="text-[11px] text-slate-400">
                    {isAr ? cal.noteAr : cal.noteEn}
                  </span>
                </div>
                <div className="grid grid-cols-2 lg:grid-cols-4 gap-2 text-xs font-mono tabular-nums">
                  {cal.buckets.map((b) => (
                    <div
                      key={b.bucket}
                      className="px-3 py-2 rounded-lg bg-[#060A13] border border-[#172236]"
                    >
                      <div className="flex items-center justify-between">
                        <span className="text-[#F0B90B] font-bold">{b.bucket}</span>
                        <span className="text-slate-400">
                          n={b.tradesCount}
                          {b.smallSampleWarning && b.tradesCount > 0 ? ' (<20)' : ''}
                        </span>
                      </div>
                      <div className="text-white font-bold mt-1">
                        {b.tradesCount > 0 ? `${b.empiricalWinRatePct}%` : '—'}
                      </div>
                      <div className="text-[10px] text-slate-400">
                        {b.tradesCount > 0
                          ? `95% CI: [${b.ciLow95Pct}% – ${b.ciHigh95Pct}%]`
                          : isAr
                            ? 'لا توجد صفقات محسومة'
                            : 'No resolved trades'}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            );
          })()}
        </section>
      )}

      {/* Filter Bar */}
      <section className="bg-[#0B1220] border border-[#1B2942] rounded-xl p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-lg bg-[#060A13] border border-[#1B2942] p-0.5 text-xs">
            {(
              [
                ['all', isAr ? 'الكل' : 'All'],
                ['telegram', isAr ? 'تنبيهات تيليجرام' : 'Telegram'],
                ['scanner', isAr ? 'صفقات التطبيق' : 'App Scanner'],
              ] as const
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                onClick={() => setSourceFilter(id)}
                className={`px-3 py-1 rounded-md whitespace-nowrap transition-colors ${
                  sourceFilter === id
                    ? 'bg-[#F0B90B] text-[#060A13] font-bold'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          <div className="inline-flex rounded-lg bg-[#060A13] border border-[#1B2942] p-0.5 text-xs">
            {(
              [
                ['all', isAr ? 'كل الحالات' : 'All Status'],
                ['active', isAr ? 'نشط' : 'Active'],
                ['wins', isAr ? 'حقق TP1+' : 'TP1+ Hit'],
                ['tp3', isAr ? 'TP3 كامل' : 'TP3'],
                ['sl', isAr ? 'SL' : 'SL'],
              ] as const
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                onClick={() => setStatusFilter(id)}
                className={`px-2.5 py-1 rounded-md whitespace-nowrap transition-colors ${
                  statusFilter === id
                    ? 'bg-[#162238] text-white font-semibold'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        <input
          type="text"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder={isAr ? 'ابحث برمز العملة...' : 'Filter symbol...'}
          className="w-full sm:w-52 bg-[#060A13] border border-[#1B2942] rounded-lg px-3 py-1.5 text-xs text-white"
        />
      </section>

      {/* Tracked Signals Table */}
      <section className="bg-[#0B1220] border border-[#1B2942] rounded-xl overflow-hidden">
        {filtered.length === 0 ? (
          <div className="p-10 text-center space-y-2 text-xs text-slate-400">
            <div>
              {outcomes.length === 0
                ? isAr
                  ? 'لم يتم تسجيل إشارات متابعة بعد — شغّل «فحص الآن» أو أرسل إشارة إلى تيليجرام لبدء حساب نسبة النجاح والأهداف تلقائياً.'
                  : 'No signals tracked yet. Run a scan or dispatch a Telegram alert to start live TP/SL outcome tracking.'
                : isAr
                  ? 'لا توجد نتائج مطابقة لمرشحات البحث الحالية.'
                  : 'No tracked signals match the current filters.'}
            </div>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="bg-[#080D18] text-slate-400 border-b border-[#1B2942]">
                  <th className="py-3 px-4 text-start">{isAr ? 'العملة والمصدر' : 'Pair & Source'}</th>
                  <th className="py-3 px-3 text-end">{isAr ? 'سعر الدخول' : 'Entry'}</th>
                  <th className="py-3 px-3 text-end">{isAr ? 'السعر الحالي' : 'Live'}</th>
                  <th className="py-3 px-3 text-end">{isAr ? 'الأداء / الذروة' : 'Live / Peak %'}</th>
                  <th className="py-3 px-3 text-start">{isAr ? 'الأهداف والوقف (TP1·TP2·TP3·SL)' : 'Targets & SL'}</th>
                  <th className="py-3 px-3 text-start">{isAr ? 'الحالة' : 'Outcome'}</th>
                  <th className="py-3 px-3 text-end">{isAr ? 'التوقيت' : 'Tracked At'}</th>
                  <th className="py-3 px-4 text-end">{isAr ? 'أدوات' : 'Tools'}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#152036]">
                {filtered.map((rec) => {
                  const badge = statusBadge(rec.status);
                  const pnlColor =
                    rec.currentPnlPct >= 0 ? 'text-[#10B981]' : 'text-[#EF4444]';
                  const tp1Done = Boolean(rec.tp1HitAt) || rec.status === 'tp1_hit' || rec.status === 'tp2_hit' || rec.status === 'tp3_hit';
                  const tp2Done = Boolean(rec.tp2HitAt) || rec.status === 'tp2_hit' || rec.status === 'tp3_hit';
                  const tp3Done = Boolean(rec.tp3HitAt) || rec.status === 'tp3_hit';
                  const slDone = rec.status === 'sl_hit';

                  return (
                    <tr key={rec.id} className="hover:bg-[#101A2E] transition-colors">
                      <td className="py-3 px-4">
                        <div className="flex items-center gap-2 font-bold text-white">
                          <span>{rec.symbol}</span>
                          <span className="font-mono text-[10px] text-slate-400 uppercase">
                            {rec.timeframe}
                          </span>
                          <span
                            className={`text-[10px] px-1.5 py-0.5 rounded border ${
                              rec.source === 'telegram'
                                ? 'bg-[#38BDF8]/10 text-[#38BDF8] border-[#38BDF8]/30'
                                : 'bg-[#162238] text-slate-300 border-[#283B5E]'
                            }`}
                          >
                            {rec.source === 'telegram'
                              ? isAr
                                ? 'تيليجرام'
                                : 'Telegram'
                              : isAr
                                ? 'التطبيق'
                                : 'App'}
                          </span>
                        </div>
                        <div className="text-[11px] text-slate-400 truncate max-w-[210px] mt-0.5">
                          {isAr ? rec.alertTypeAr : rec.alertType}
                        </div>
                      </td>

                      <td className="py-3 px-3 text-end font-mono tabular-nums text-[#F0B90B]">
                        ${formatPrice(rec.entryPrice)}
                      </td>

                      <td className="py-3 px-3 text-end font-mono tabular-nums text-white font-semibold">
                        ${formatPrice(rec.currentPrice)}
                      </td>

                      <td className="py-3 px-3 text-end font-mono tabular-nums">
                        <div className={`font-bold ${pnlColor}`}>
                          {formatPct(rec.currentPnlPct)}
                        </div>
                        <div className="text-[10px] text-[#10B981]">
                          {isAr ? 'ذروة' : 'Peak'} {formatPct(rec.maxGainPct)}
                        </div>
                      </td>

                      <td className="py-3 px-3 font-mono tabular-nums text-[11px]">
                        <div className="flex flex-wrap items-center gap-2">
                          <span
                            className={`inline-flex items-center gap-0.5 ${
                              tp1Done ? 'text-[#10B981] font-bold' : 'text-slate-400'
                            }`}
                          >
                            {tp1Done && <CheckCircle2 className="w-3 h-3" />}
                            TP1 ${formatPrice(rec.tp1)}
                          </span>
                          <span
                            className={`inline-flex items-center gap-0.5 ${
                              tp2Done ? 'text-[#06B6D4] font-bold' : 'text-slate-400'
                            }`}
                          >
                            {tp2Done && <CheckCircle2 className="w-3 h-3" />}
                            TP2 ${formatPrice(rec.tp2)}
                          </span>
                          <span
                            className={`inline-flex items-center gap-0.5 ${
                              tp3Done ? 'text-[#10B981] font-bold' : 'text-slate-400'
                            }`}
                          >
                            {tp3Done && <CheckCircle2 className="w-3 h-3" />}
                            TP3 ${formatPrice(rec.tp3)}
                          </span>
                          <span
                            className={`inline-flex items-center gap-0.5 ${
                              slDone ? 'text-[#EF4444] font-bold' : 'text-slate-500'
                            }`}
                          >
                            {slDone && <ShieldAlert className="w-3 h-3" />}
                            SL ${formatPrice(rec.stopLoss)}
                          </span>
                        </div>
                      </td>

                      <td className="py-3 px-3">
                        <span
                          className={`inline-block px-2 py-0.5 rounded-md border text-[11px] font-semibold whitespace-nowrap ${badge.cls}`}
                        >
                          {badge.label}
                        </span>
                      </td>

                      <td className="py-3 px-3 text-end font-mono tabular-nums text-[11px] text-slate-400 whitespace-nowrap">
                        {formatDateTime(rec.createdAt, lang)}
                      </td>

                      <td className="py-3 px-4 text-end">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => onOpenChart(rec.symbol, rec.timeframe)}
                            title={isAr ? 'الشارت' : 'Chart'}
                            className="p-1.5 rounded border border-[#243757] text-slate-300 hover:text-white hover:border-[#3B82F6]"
                          >
                            <LineChart className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => onOpenAnalyst(rec.symbol, rec.timeframe)}
                            title={isAr ? 'وضع المحلل' : 'Analyst Mode'}
                            className="p-1.5 rounded border border-[#243757] text-slate-300 hover:text-[#F0B90B] hover:border-[#F0B90B]/60"
                          >
                            <Sparkles className="w-3.5 h-3.5" />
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
    </div>
  );
};
