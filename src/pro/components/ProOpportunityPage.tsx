import React, { useMemo, useState } from 'react';
import {
  ArrowLeft,
  Compass,
  Filter,
  Layers,
  LogOut,
  Search,
} from 'lucide-react';
import { OpportunityIntelligenceView } from '../../components/OpportunityIntelligenceView.tsx';
import type { PlatformStrategy } from '../../engine/platformTypes.ts';
import type { ProOpportunityGrade, ProOpportunityInsight } from '../../engine/proInsights.ts';
import { buildProInsightsSnapshot } from '../../engine/proInsights.ts';
import type { BtcRegimeSnapshot, Language, ScannerSettings, Timeframe, UnifiedScanResult } from '../../engine/types.ts';
import { ProUnifiedSignalCard } from './ProUnifiedSignalCard.tsx';

interface Props {
  lang: Language;
  results: UnifiedScanResult[];
  progress: { running: boolean; scanned: number; total: number; lastCompletedAt: number | null; lastError: string | null };
  btcRegime: BtcRegimeSnapshot | null;
  settings?: ScannerSettings | null;
  platformStrategies?: PlatformStrategy[];
  watchlist: string[];
  onToggleWatchlist: (symbol: string) => void;
  onOpenChart: (symbol: string, timeframe?: Timeframe) => void;
  onPaperSimulate?: (coin: UnifiedScanResult) => Promise<{ ok: boolean; error?: string } | void>;
  onExplainCoin?: (insight: ProOpportunityInsight) => void;
  onNavigate: (path: string) => void;
  onLogout: () => void;
}

export const ProOpportunityPage: React.FC<Props> = ({
  lang,
  results,
  progress,
  btcRegime,
  settings,
  platformStrategies,
  watchlist,
  onToggleWatchlist,
  onOpenChart,
  onPaperSimulate,
  onExplainCoin,
  onNavigate,
  onLogout,
}) => {
  const ar = lang === 'ar';
  const [gradeTab, setGradeTab] = useState<'ALL' | ProOpportunityGrade>('ALL');
  const [query, setQuery] = useState('');
  const [onlyLiquid, setOnlyLiquid] = useState(false);
  const [onlyTightSpread, setOnlyTightSpread] = useState(false);
  const [onlyUnusualVol, setOnlyUnusualVol] = useState(false);
  const [showLegacyView, setShowLegacyView] = useState(false);

  const snapshot = useMemo(
    () => buildProInsightsSnapshot(results, btcRegime, { platformStrategies, settings }),
    [results, btcRegime, platformStrategies, settings]
  );

  const filtered = useMemo(() => {
    const q = query.trim().toUpperCase();
    return snapshot.items.filter((item) => {
      if (q && !item.symbol.includes(q)) return false;
      if (gradeTab !== 'ALL' && item.grade !== gradeTab) return false;
      if (onlyLiquid && !item.liquidityQualified) return false;
      if (onlyTightSpread && !item.spreadAcceptable) return false;
      if (onlyUnusualVol && !item.unusualVolume) return false;
      return true;
    });
  }, [snapshot.items, query, gradeTab, onlyLiquid, onlyTightSpread, onlyUnusualVol]);

  return (
    <div dir={ar ? 'rtl' : 'ltr'} className="scalping-pro-page min-h-screen bg-[#060A13] text-slate-100">
      <header className="scalping-pro-header sticky top-0 z-20 flex flex-wrap items-center justify-between gap-3 border-b border-[#1B2942] bg-[#080E1A]/95 px-4 py-3 backdrop-blur">
        <div className="flex items-center gap-3">
          <div className="rounded-xl border border-cyan-400/20 bg-cyan-400/10 p-2 text-cyan-200">
            <Compass className="h-5 w-5" />
          </div>
          <div>
            <h1 className="font-black">
              ScalpingDZ <span className="text-cyan-300">Pro</span>
            </h1>
            <p className="text-[10px] text-slate-500">
              {ar ? 'مركز الفرص الموحد — تقييم السيولة والسبريد وسياق BTC' : 'Unified Opportunity Center — Liquidity, Spread & BTC Context'}
            </p>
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
            {ar ? 'سجل الاستراتيجيات' : 'Strategies'}
          </button>
          <button onClick={() => onNavigate('/pro/engines')} className="rounded-lg border border-slate-700 px-3 py-2 text-xs">
            {ar ? 'محركات السوق' : 'Market Engines'}
          </button>
          <button onClick={onLogout} aria-label={ar ? 'تسجيل الخروج' : 'Sign out'} className="rounded-lg border border-slate-700 p-2">
            <LogOut className="h-4 w-4" />
          </button>
        </div>
      </header>

      <main className="mx-auto max-w-[1700px] space-y-5 p-3 sm:p-5 lg:p-7">
        {/* Coverage Summary & Strict Classifier Explanation */}
        <section className="rounded-3xl border border-cyan-400/15 bg-gradient-to-br from-[#10243B] via-[#0B1628] to-[#0B1220] p-5">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div>
              <div className="text-[10px] font-bold tracking-wide text-cyan-200">
                {ar ? 'الباب الثالث · ذكاء الفرص الموحد' : 'SECTION 03 · OPPORTUNITY CENTER'}
              </div>
              <h2 className="mt-1.5 text-2xl font-black text-white">
                {ar ? 'تصنيف السوق الصارم (A / B / C / REJECT)' : 'Strict Market Opportunity Grading (A / B / C / REJECT)'}
              </h2>
              <p className="mt-1.5 max-w-4xl text-xs leading-6 text-slate-400">
                {ar
                  ? 'يخضع كل زوج USDT لفحص السيولة (≥ $1M)، والسبريد (≤ 0.15%)، وسياق BTC على 5m و15m و1h، وتوافق الاستراتيجيات النشطة. الدرجة ≥ 75 وحدها لا تمنح الفئة A عند فشل أي شرط جوهري.'
                  : 'Every USDT Spot pair is screened for liquidity (>= $1M), spread (<= 0.15%), BTC 5m/15m/1h context, and engine confluence. A raw score >= 75 alone never forces Grade A.'}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setShowLegacyView((v) => !v)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 bg-[#07101D] px-3 py-2 text-xs text-slate-300 hover:text-white"
            >
              <Layers className="h-3.5 w-3.5 text-cyan-300" />
              {showLegacyView
                ? ar ? 'العودة لبطاقات Pro الموحدة' : 'Show Unified Pro Cards'
                : ar ? 'عرض الرادار الكلاسيكي' : 'Classic Radar View'}
            </button>
          </div>

          <div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-6">
            {[
              { label: ar ? 'إجمالي المفحوص' : 'Analyzed Pairs', val: snapshot.totalAnalyzed, cls: 'text-white' },
              { label: ar ? 'الفئة A (مؤهلة)' : 'Grade A', val: snapshot.gradeCounts.A, cls: 'text-emerald-300' },
              { label: ar ? 'الفئة B (مشروطة)' : 'Grade B', val: snapshot.gradeCounts.B, cls: 'text-cyan-200' },
              { label: ar ? 'الفئة C (مراقبة)' : 'Grade C', val: snapshot.gradeCounts.C, cls: 'text-[#F0B90B]' },
              { label: ar ? 'مستبعدة REJECT' : 'REJECT', val: snapshot.gradeCounts.REJECT, cls: 'text-rose-300' },
              { label: ar ? 'حجم غير معتاد' : 'Unusual Volume', val: snapshot.unusualVolumeCount, cls: 'text-amber-200' },
            ].map((stat) => (
              <div key={stat.label} className="rounded-xl border border-slate-800 bg-[#07101D] p-3">
                <div className="text-[10px] text-slate-500">{stat.label}</div>
                <div className={`mt-1 font-mono text-xl font-black ${stat.cls}`}>{stat.val}</div>
              </div>
            ))}
          </div>
        </section>

        {!showLegacyView ? (
          <>
            {/* Filter Controls */}
            <section className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#1B2942] bg-[#0B1220] p-3">
              <div className="flex flex-wrap items-center gap-2">
                {(['ALL', 'A', 'B', 'C', 'REJECT'] as const).map((g) => (
                  <button
                    key={g}
                    type="button"
                    onClick={() => setGradeTab(g)}
                    className={`rounded-lg border px-3 py-1.5 text-xs font-bold ${
                      gradeTab === g
                        ? 'border-cyan-400/50 bg-cyan-400/15 text-cyan-200'
                        : 'border-slate-700 bg-[#07101D] text-slate-400'
                    }`}
                  >
                    {g === 'ALL' ? (ar ? `الكل (${snapshot.totalAnalyzed})` : `All (${snapshot.totalAnalyzed})`) : `${g} (${snapshot.gradeCounts[g]})`}
                  </button>
                ))}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <label className="relative">
                  <Search className="absolute start-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-500" />
                  <input
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    placeholder={ar ? 'رمز العملة...' : 'Symbol...'}
                    className="w-40 rounded-lg border border-slate-700 bg-[#07101D] py-1.5 ps-8 pe-3 text-xs text-white"
                  />
                </label>
                <button
                  type="button"
                  onClick={() => setOnlyLiquid((v) => !v)}
                  className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-[11px] font-semibold ${
                    onlyLiquid ? 'border-emerald-400/40 bg-emerald-500/15 text-emerald-200' : 'border-slate-700 text-slate-400'
                  }`}
                >
                  <Filter className="h-3 w-3" /> {ar ? 'سيولة ≥ $1M' : 'Liq >= $1M'}
                </button>
                <button
                  type="button"
                  onClick={() => setOnlyTightSpread((v) => !v)}
                  className={`rounded-lg border px-2.5 py-1.5 text-[11px] font-semibold ${
                    onlyTightSpread ? 'border-cyan-400/40 bg-cyan-400/15 text-cyan-200' : 'border-slate-700 text-slate-400'
                  }`}
                >
                  {ar ? 'سبريد ≤ 0.15%' : 'Spread <= 0.15%'}
                </button>
                <button
                  type="button"
                  onClick={() => setOnlyUnusualVol((v) => !v)}
                  className={`rounded-lg border px-2.5 py-1.5 text-[11px] font-semibold ${
                    onlyUnusualVol ? 'border-amber-400/40 bg-amber-500/15 text-amber-200' : 'border-slate-700 text-slate-400'
                  }`}
                >
                  {ar ? 'حجم غير معتاد' : 'Unusual Vol'}
                </button>
              </div>
            </section>

            {/* Unified Signal Cards Grid */}
            <section className="grid grid-cols-1 gap-4 xl:grid-cols-2">
              {filtered.slice(0, 40).map((insight) => {
                const rawCoin = results.find((r) => r.symbol === insight.symbol);
                return (
                  <ProUnifiedSignalCard
                    key={insight.symbol}
                    insight={insight}
                    lang={lang}
                    onInspect={(sym) => onOpenChart(sym, insight.primaryTimeframe)}
                    onPaperSimulate={
                      onPaperSimulate && rawCoin
                        ? () => {
                            void onPaperSimulate(rawCoin);
                          }
                        : undefined
                    }
                    onExplainAi={onExplainCoin}
                  />
                );
              })}
              {filtered.length === 0 && (
                <div className="col-span-full rounded-2xl border border-dashed border-slate-800 bg-[#0B1220] p-10 text-center text-xs text-slate-500">
                  {ar ? 'لا توجد عملات تطابق معايير التصفية المختارة.' : 'No symbols match the selected opportunity filters.'}
                </div>
              )}
            </section>
          </>
        ) : (
          <section className="rounded-2xl border border-[#1B2942] bg-[#0B1220] p-2 sm:p-4">
            <OpportunityIntelligenceView
              results={results}
              progress={progress}
              btcRegime={btcRegime}
              watchlist={watchlist}
              lang={lang}
              onRunScan={() => undefined}
              onStopScan={() => undefined}
              onOpenChart={onOpenChart}
              onToggleWatchlist={onToggleWatchlist}
              readOnly
            />
          </section>
        )}
      </main>
    </div>
  );
};
