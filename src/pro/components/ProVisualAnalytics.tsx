import React, { useMemo } from 'react';
import { Activity, BarChart2, TrendingUp } from 'lucide-react';
import type { ProInsightsSnapshot } from '../../engine/proInsights.ts';
import type { Language, PaperTradePosition } from '../../engine/types.ts';

interface ProVisualAnalyticsProps {
  snapshot: ProInsightsSnapshot;
  paperPositions: PaperTradePosition[];
  lang: Language;
}

export const ProVisualAnalytics: React.FC<ProVisualAnalyticsProps> = ({
  snapshot,
  paperPositions,
  lang,
}) => {
  const ar = lang === 'ar';

  // Engine agreement metrics across all analyzed coins
  const agreementSummary = useMemo(() => {
    const items = snapshot.items;
    if (items.length === 0) {
      return { alignedTotal: 0, conflictingTotal: 0, neutralTotal: 0, pctAligned: 0, pctConflicting: 0 };
    }
    let alignedTotal = 0;
    let conflictingTotal = 0;
    let neutralTotal = 0;
    for (const item of items) {
      for (const v of item.strategyVotes) {
        if (v.status === 'DISABLED' || v.status === 'PAUSED' || v.insufficientData) continue;
        if (v.aligned) alignedTotal++;
        else if (v.conflicting) conflictingTotal++;
        else neutralTotal++;
      }
    }
    const sum = Math.max(1, alignedTotal + conflictingTotal + neutralTotal);
    return {
      alignedTotal,
      conflictingTotal,
      neutralTotal,
      pctAligned: Math.round((alignedTotal / sum) * 100),
      pctConflicting: Math.round((conflictingTotal / sum) * 100),
    };
  }, [snapshot.items]);

  // Activity lifecycle stages count
  const stageBars = useMemo(() => {
    const counts = new Map<string, { en: string; ar: string; count: number }>();
    for (const item of snapshot.items) {
      const key = item.lifecycleStageEn || 'Watch';
      const cur = counts.get(key) || {
        en: key,
        ar: item.lifecycleStageAr || key,
        count: 0,
      };
      cur.count += 1;
      counts.set(key, cur);
    }
    return Array.from(counts.values())
      .sort((a, b) => b.count - a.count)
      .slice(0, 5);
  }, [snapshot.items]);

  // Paper realized cumulative PnL curve (strictly from real closed paper positions)
  const paperCurve = useMemo(() => {
    const closed = paperPositions
      .filter((p) => p.executionMode !== 'live_binance' && (p.closedAt || p.status.startsWith('closed')))
      .sort((a, b) => (a.closedAt || a.updatedAt) - (b.closedAt || b.updatedAt));
    if (closed.length === 0) return null;
    let running = 0;
    const pts = closed.map((p, idx) => {
      running += p.netPnlUsd || 0;
      return { idx, val: running, symbol: p.symbol };
    });
    const min = Math.min(0, ...pts.map((p) => p.val));
    const max = Math.max(1, ...pts.map((p) => p.val));
    const span = Math.max(1e-6, max - min);
    const width = 260;
    const height = 64;
    const path = pts
      .map((pt, i) => {
        const x = pts.length === 1 ? width : (i / (pts.length - 1)) * width;
        const y = height - ((pt.val - min) / span) * (height - 10) - 5;
        return `${i === 0 ? 'M' : 'L'} ${x.toFixed(1)} ${y.toFixed(1)}`;
      })
      .join(' ');
    return {
      path,
      finalVal: running,
      count: closed.length,
      width,
      height,
    };
  }, [paperPositions]);

  const totalAnalyzed = Math.max(1, snapshot.totalAnalyzed);

  return (
    <div className="space-y-3">
      {/* 1. Grade & Strategy Alignment Distribution */}
      <article className="ops-panel rounded-2xl p-4 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h3 className="flex items-center gap-2 text-xs font-bold text-white">
            <BarChart2 className="h-4 w-4 text-blue-400" />
            <span>{ar ? 'مؤشر توافق المحركات والفئات' : 'Engine Alignment & Grade Mix'}</span>
          </h3>
          <span className="font-mono tabular-nums text-[11px] text-slate-400">
            {snapshot.totalAnalyzed} {ar ? 'زوج' : 'pairs'}
          </span>
        </div>

        {snapshot.totalAnalyzed === 0 ? (
          <div className="rounded-xl border border-dashed border-[#1A2740] p-4 text-center text-[11px] text-slate-500">
            {ar ? 'بانتظار إكمال أول مسح لتحليل التوافق.' : 'Run or wait for scan snapshot to chart engine agreement.'}
          </div>
        ) : (
          <>
            {/* Grade proportion bar */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-[11px] text-slate-400">
                <span>{ar ? 'نسبة التصنيف المؤسسي' : 'Grade Composition'}</span>
                <span className="font-mono tabular-nums text-slate-200">
                  A:{snapshot.gradeCounts.A} · B:{snapshot.gradeCounts.B} · C:{snapshot.gradeCounts.C} · R:{snapshot.gradeCounts.REJECT}
                </span>
              </div>
              <div className="flex h-2.5 w-full overflow-hidden rounded-full bg-[#060C18]">
                <div
                  style={{ width: `${(snapshot.gradeCounts.A / totalAnalyzed) * 100}%` }}
                  className="bg-emerald-500 transition-all"
                  title={`Grade A: ${snapshot.gradeCounts.A}`}
                />
                <div
                  style={{ width: `${(snapshot.gradeCounts.B / totalAnalyzed) * 100}%` }}
                  className="bg-blue-500 transition-all"
                  title={`Grade B: ${snapshot.gradeCounts.B}`}
                />
                <div
                  style={{ width: `${(snapshot.gradeCounts.C / totalAnalyzed) * 100}%` }}
                  className="bg-amber-400 transition-all"
                  title={`Grade C: ${snapshot.gradeCounts.C}`}
                />
                <div
                  style={{ width: `${(snapshot.gradeCounts.REJECT / totalAnalyzed) * 100}%` }}
                  className="bg-rose-600/80 transition-all"
                  title={`REJECT: ${snapshot.gradeCounts.REJECT}`}
                />
              </div>
            </div>

            {/* Aligned vs Conflicting engine ratio */}
            <div className="grid grid-cols-2 gap-2 pt-1 font-mono tabular-nums text-[11px]">
              <div className="rounded-xl border border-emerald-500/25 bg-emerald-500/10 px-3 py-2">
                <div className="text-[10px] text-emerald-300/80">
                  {ar ? 'تصويت مؤيد' : 'Aligned Votes'}
                </div>
                <div className="mt-0.5 text-sm font-bold text-emerald-300">
                  {agreementSummary.pctAligned}% ({agreementSummary.alignedTotal})
                </div>
              </div>
              <div className="rounded-xl border border-purple-500/25 bg-purple-500/10 px-3 py-2">
                <div className="text-[10px] text-purple-300/80">
                  {ar ? 'تصويت متعارض' : 'Conflicting Votes'}
                </div>
                <div className="mt-0.5 text-sm font-bold text-purple-300">
                  {agreementSummary.pctConflicting}% ({agreementSummary.conflictingTotal})
                </div>
              </div>
            </div>
          </>
        )}
      </article>

      {/* 2. Market Lifecycle Activity Stages */}
      <article className="ops-panel rounded-2xl p-4 space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <h3 className="flex items-center gap-2 text-xs font-bold text-white">
            <Activity className="h-4 w-4 text-cyan-300" />
            <span>{ar ? 'توزيع مراحل نشاط السوق' : 'Market Activity Stages'}</span>
          </h3>
          <span className="font-mono tabular-nums text-[11px] text-amber-300">
            {snapshot.unusualVolumeCount} {ar ? 'حجم غير معتاد' : 'Vol Surge'}
          </span>
        </div>

        {stageBars.length === 0 ? (
          <div className="text-[11px] text-slate-500">
            {ar ? 'لا توجد مراحل مرصودة بعد.' : 'No lifecycle stages recorded yet.'}
          </div>
        ) : (
          <div className="space-y-2">
            {stageBars.map((st) => {
              const pct = Math.round((st.count / totalAnalyzed) * 100);
              return (
                <div key={st.en} className="space-y-1 text-[11px]">
                  <div className="flex items-center justify-between">
                    <span className="truncate text-slate-300">{ar ? st.ar : st.en}</span>
                    <span className="font-mono tabular-nums text-slate-400">
                      {st.count} ({pct}%)
                    </span>
                  </div>
                  <div className="h-1.5 w-full overflow-hidden rounded-full bg-[#060C18]">
                    <div
                      className="h-full rounded-full bg-gradient-to-r from-cyan-400 to-blue-500"
                      style={{ width: `${Math.max(4, pct)}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </article>

      {/* 3. Real Paper Simulation Equity Curve */}
      <article className="ops-panel rounded-2xl p-4 space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <h3 className="flex items-center gap-2 text-xs font-bold text-white">
            <TrendingUp className="h-4 w-4 text-emerald-300" />
            <span>{ar ? 'منحنى المحاكاة الورقية الفعلي' : 'Paper Simulation Curve'}</span>
          </h3>
          {paperCurve && (
            <span
              className={`font-mono tabular-nums text-xs font-bold ${
                paperCurve.finalVal >= 0 ? 'text-emerald-300' : 'text-rose-300'
              }`}
            >
              {paperCurve.finalVal >= 0 ? '+' : ''}${paperCurve.finalVal.toFixed(2)}
            </span>
          )}
        </div>

        {paperCurve ? (
          <div className="space-y-1.5">
            <svg
              viewBox={`0 0 ${paperCurve.width} ${paperCurve.height}`}
              className="h-16 w-full overflow-visible rounded-lg bg-[#050A14] p-1"
              role="img"
              aria-label={ar ? 'منحنى نتائج الصفقات الورقية المغلقة' : 'Closed paper trades PnL curve'}
            >
              <path
                d={paperCurve.path}
                fill="none"
                stroke={paperCurve.finalVal >= 0 ? '#10B981' : '#E11D48'}
                strokeWidth="2.2"
                strokeLinecap="round"
              />
            </svg>
            <div className="text-[10px] text-slate-500 font-mono tabular-nums">
              {ar
                ? `${paperCurve.count} صفقة محاكاة مغلقة (افتراضية بالكامل)`
                : `${paperCurve.count} closed simulated paper trades`}
            </div>
          </div>
        ) : (
          <div className="rounded-xl border border-dashed border-[#1A2740] p-3 text-[11px] text-slate-500">
            {ar
              ? 'لا توجد صفقات محاكاة مغلقة بعد — يظهر المنحنى فور إغلاق أول صفقة ورقية.'
              : 'No closed paper trades yet — performance curve populates automatically as paper trades resolve.'}
          </div>
        )}
      </article>
    </div>
  );
};
