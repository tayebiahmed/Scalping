import {
  CalendarClock,
  Check,
  Clock,
  Copy,
  ExternalLink,
  Layers,
  LineChart,
  Rocket,
  Search,
  ShieldAlert,
  SlidersHorizontal,
  Sparkles,
  Star,
  TrendingUp,
} from 'lucide-react';
import React, { useEffect, useMemo, useState } from 'react';
import { compareSignalsDescending, getSetupGlowTier } from '../engine/scoring.ts';
import type {
  InvestmentHorizonId,
  Language,
  Timeframe,
  UnifiedScanResult,
} from '../engine/types.ts';
import {
  estimatePumpRemainingWindow,
  formatCompactUsd,
  formatPct,
  formatPrice,
  formatTime,
  getCandleRemainingInfo,
  getSignalElapsedInfo,
} from '../utils/format.ts';
import { buildCopyableSignalText, pctDiffLabel } from '../utils/signalCopy.ts';
import { ImportanceLegend, SetupImportanceIcon } from './SetupImportanceIcon.tsx';

export type PumpInvestTab = 'pump' | '1m' | '2m' | '1y' | 'matrix';

interface PumpAndInvestViewProps {
  results: UnifiedScanResult[];
  watchlist: string[];
  lang: Language;
  initialTab?: PumpInvestTab;
  onToggleWatchlist: (symbol: string) => void;
  onOpenChart: (symbol: string, tf?: Timeframe) => void;
  onInspectSignal: (symbol: string) => void;
  onOpenAnalyst?: (symbol: string, tf?: Timeframe) => void;
}

export const PumpAndInvestView: React.FC<PumpAndInvestViewProps> = ({
  results,
  watchlist,
  lang,
  initialTab = 'pump',
  onToggleWatchlist,
  onOpenChart,
  onInspectSignal,
  onOpenAnalyst,
}) => {
  const isAr = lang === 'ar';
  const [activeTab, setActiveTab] = useState<PumpInvestTab>(initialTab);
  const [search, setSearch] = useState('');
  const [minScore, setMinScore] = useState<number>(0);
  const [hideExtended, setHideExtended] = useState<boolean>(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [nowMs, setNowMs] = useState<number>(() => Date.now());

  useEffect(() => {
    const timer = window.setInterval(() => setNowMs(Date.now()), 5000);
    return () => window.clearInterval(timer);
  }, []);

  const handleCopy = async (id: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      setTimeout(() => setCopiedId(null), 1400);
    } catch {
      // Ignore clipboard failures
    }
  };

  const summary = useMemo(() => {
    let imminentPump = 0;
    let strong1m = 0;
    let strong2m = 0;
    let strong1y = 0;

    for (const r of results) {
      if (
        r.pumpCandidate &&
        !r.pumpCandidate.alreadyExtended &&
        (r.pumpCandidate.stage === 'imminent_pump_setup' || r.pumpCandidate.score >= 68)
      ) {
        imminentPump++;
      }
      const h = r.investmentOutlook?.horizons;
      if (h) {
        if (h['1m'].score >= 62) strong1m++;
        if (h['2m'].score >= 62) strong2m++;
        if (h['1y'].score >= 62) strong1y++;
      }
    }
    return { imminentPump, strong1m, strong2m, strong1y };
  }, [results]);

  const filtered = useMemo(() => {
    const q = search.trim().toUpperCase();
    return results
      .filter((r) => {
        if (q && !r.symbol.includes(q)) return false;

        if (activeTab === 'pump') {
          const pc = r.pumpCandidate;
          if (!pc) return false;
          if (hideExtended && pc.alreadyExtended) return false;
          return pc.score >= minScore;
        }

        if (activeTab === '1m' || activeTab === '2m' || activeTab === '1y') {
          const ev = r.investmentOutlook?.horizons[activeTab];
          if (!ev) return false;
          return ev.score >= minScore;
        }

        return Boolean(r.pumpCandidate || r.investmentOutlook);
      })
      .sort((a, b) => {
        const glowRank = (t: ReturnType<typeof getSetupGlowTier>) =>
          t === 'elite' ? 2 : t === 'verified' ? 1 : 0;
        const glowDiff = glowRank(getSetupGlowTier(b)) - glowRank(getSetupGlowTier(a));
        if (glowDiff !== 0) return glowDiff;

        if (activeTab === 'pump') {
          const stageRank = (s?: string) =>
            s === 'imminent_pump_setup'
              ? 3
              : s === 'early_surge'
                ? 2
                : s === 'accumulation_coil'
                  ? 1
                  : 0;
          const srDiff =
            stageRank(b.pumpCandidate?.stage) - stageRank(a.pumpCandidate?.stage);
          if (srDiff !== 0) return srDiff;
          const pcDiff = (b.pumpCandidate?.score ?? 0) - (a.pumpCandidate?.score ?? 0);
          if (pcDiff !== 0) return pcDiff;
          return compareSignalsDescending(a, b);
        }

        if (activeTab === '1m' || activeTab === '2m' || activeTab === '1y') {
          const hDiff =
            (b.investmentOutlook?.horizons[activeTab].score ?? 0) -
            (a.investmentOutlook?.horizons[activeTab].score ?? 0);
          if (hDiff !== 0) return hDiff;
          return compareSignalsDescending(a, b);
        }

        const sumDiff =
          (b.investmentOutlook?.overallInvestScore ?? 0) +
          (b.pumpCandidate?.score ?? 0) -
          ((a.investmentOutlook?.overallInvestScore ?? 0) +
            (a.pumpCandidate?.score ?? 0));
        if (sumDiff !== 0) return sumDiff;
        return compareSignalsDescending(a, b);
      });
  }, [results, activeTab, search, minScore, hideExtended]);

  const tabs: Array<{
    id: PumpInvestTab;
    ar: string;
    en: string;
    icon: React.FC<{ className?: string }>;
  }> = [
    { id: 'pump', ar: 'مرشحو البامب القريب', en: 'Pre-Pump Candidates', icon: Rocket },
    { id: '1m', ar: 'استثمار شهر (1M)', en: '1 Month Horizon', icon: TrendingUp },
    { id: '2m', ar: 'استثمار شهرين (2M)', en: '2 Months Horizon', icon: CalendarClock },
    { id: '1y', ar: 'استثمار عام (1Y)', en: '1 Year Macro', icon: Layers },
    { id: 'matrix', ar: 'مقارنة الأفق الشاملة', en: 'Horizon Matrix', icon: SlidersHorizontal },
  ];

  const horizonTitle = (h: InvestmentHorizonId) =>
    h === '1m'
      ? isAr
        ? 'أفق 30 يوماً (شهر واحد)'
        : '30-Day Horizon (1M)'
      : h === '2m'
        ? isAr
          ? 'أفق 60 يوماً (شهران)'
          : '60-Day Horizon (2M)'
        : isAr
          ? 'أفق 365 يوماً (عام كامل)'
          : '365-Day Macro (1Y)';

  return (
    <div className="space-y-4">
      {/* Header + 4-Domain KPI Rail + Segmented Switcher */}
      <section className="bg-[#0B1220] border border-[#1B2942] rounded-xl p-5 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <div className="flex items-center gap-2">
              <Rocket className="w-5 h-5 text-[#F0B90B]" />
              <h2 className="text-lg font-bold text-white">
                {isAr
                  ? 'مركز اكتشاف البامب القادم وآفاق الاستثمار (شهر · شهرين · عام)'
                  : 'Pre-Pump Setup Radar & Multi-Horizon Investment Readiness (1M · 2M · 1Y)'}
              </h2>
            </div>
            <p className="text-xs text-slate-400 mt-1 max-w-3xl leading-relaxed">
              {isAr
                ? 'يرصد العملات ذات الانضغاط السعري وتراكم السيولة قبل الحركة الكبرى مع استبعاد العملات الممتدة، بالإضافة إلى تقييم يومي حقيقي (حتى 365 شمعة 1D) لجاهزية التجميع على مدى شهر وشهرين وعام.'
                : 'Identifies coiled volatility & buyer accumulation ahead of potential breakouts while filtering out already extended moves, alongside real 1D Binance Spot history evaluation (up to 365 days) for 1M, 2M, and 1Y investment horizons.'}
            </p>
          </div>

          <div className="flex items-center gap-2 text-[11px] text-slate-400 bg-[#060A13] border border-[#172236] rounded-lg px-3 py-2">
            <ShieldAlert className="w-4 h-4 text-[#F0B90B] shrink-0" />
            <span>
              {isAr
                ? 'تحليل فني وإحصائي للمراقبة فقط — لا يضمن حدوث بامب أو عائد مستقبلي.'
                : 'Quantitative screening only — never a guarantee of future pumps or returns.'}
            </span>
          </div>
        </div>

        {/* Interactive Summary Rail */}
        <div className="grid grid-cols-2 lg:grid-cols-4 divide-y lg:divide-y-0 lg:divide-x divide-[#172236] border border-[#172236] rounded-lg bg-[#060A13] overflow-hidden">
          <button
            type="button"
            onClick={() => setActiveTab('pump')}
            className={`text-start p-3.5 transition-colors ${
              activeTab === 'pump' ? 'bg-[#0F1B30]' : 'hover:bg-[#0B1426]'
            }`}
          >
            <div className="text-[11px] text-[#F0B90B] font-medium">
              {isAr ? 'جاهز لانطلاقة محتملة (Pre-Pump)' : 'Imminent Pre-Pump Coils'}
            </div>
            <div className="text-xl font-bold font-mono tabular-nums text-white mt-0.5">
              {summary.imminentPump}
            </div>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('1m')}
            className={`text-start p-3.5 transition-colors ${
              activeTab === '1m' ? 'bg-[#0F1B30]' : 'hover:bg-[#0B1426]'
            }`}
          >
            <div className="text-[11px] text-[#10B981] font-medium">
              {isAr ? 'جاهزية أفق شهر (1M · 62+)' : '1-Month Ready (62+)'}
            </div>
            <div className="text-xl font-bold font-mono tabular-nums text-[#10B981] mt-0.5">
              {summary.strong1m}
            </div>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('2m')}
            className={`text-start p-3.5 transition-colors ${
              activeTab === '2m' ? 'bg-[#0F1B30]' : 'hover:bg-[#0B1426]'
            }`}
          >
            <div className="text-[11px] text-[#3B82F6] font-medium">
              {isAr ? 'جاهزية أفق شهرين (2M · 62+)' : '2-Month Ready (62+)'}
            </div>
            <div className="text-xl font-bold font-mono tabular-nums text-[#3B82F6] mt-0.5">
              {summary.strong2m}
            </div>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('1y')}
            className={`text-start p-3.5 transition-colors ${
              activeTab === '1y' ? 'bg-[#0F1B30]' : 'hover:bg-[#0B1426]'
            }`}
          >
            <div className="text-[11px] text-[#06B6D4] font-medium">
              {isAr ? 'جاهزية استثمار عام (1Y · 62+)' : '1-Year Macro Ready (62+)'}
            </div>
            <div className="text-xl font-bold font-mono tabular-nums text-[#06B6D4] mt-0.5">
              {summary.strong1y}
            </div>
          </button>
        </div>

        {/* Segmented Horizon Tabs + Filters */}
        <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
          <div className="flex flex-wrap gap-1.5">
            {tabs.map((tb) => {
              const Icon = tb.icon;
              const active = activeTab === tb.id;
              return (
                <button
                  key={tb.id}
                  type="button"
                  onClick={() => setActiveTab(tb.id)}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors whitespace-nowrap shrink-0 ${
                    active
                      ? 'bg-[#F0B90B] text-[#060A13] border-[#F0B90B] font-bold'
                      : 'bg-[#060A13] text-slate-300 border-[#1B2942] hover:border-[#2F466E]'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5 shrink-0" />
                  <span>{isAr ? tb.ar : tb.en}</span>
                </button>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center gap-2.5 text-xs w-full lg:w-auto">
            <div className="relative flex-1 sm:flex-initial min-w-0 w-full sm:w-auto sm:min-w-[180px]">
              <Search className="w-3.5 h-3.5 text-slate-500 absolute top-1/2 -translate-y-1/2 start-3 pointer-events-none" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder={isAr ? 'تصفية بالرمز...' : 'Filter symbol...'}
                className="w-full bg-[#060A13] border border-[#1B2942] rounded-lg ps-8 pe-3 py-1.5 text-xs text-white font-mono uppercase"
              />
            </div>

            {activeTab === 'pump' && (
              <label className="inline-flex items-center gap-2 px-2.5 py-1.5 rounded-lg bg-[#060A13] border border-[#1B2942] text-slate-300 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={hideExtended}
                  onChange={(e) => setHideExtended(e.target.checked)}
                  className="accent-[#F0B90B]"
                />
                <span>
                  {isAr ? 'إخفاء العملات التي صعدت بالفعل' : 'Hide Already Pumped'}
                </span>
              </label>
            )}

            {activeTab !== 'matrix' && (
              <label className="flex items-center gap-1.5 text-slate-400">
                <span>{isAr ? 'الحد الأدنى:' : 'Min Score:'}</span>
                <select
                  value={minScore}
                  onChange={(e) => setMinScore(Number(e.target.value))}
                  className="bg-[#060A13] border border-[#1B2942] rounded-lg px-2 py-1.5 text-white font-mono"
                >
                  <option value={0}>{isAr ? 'الكل (0+)' : 'All (0+)'}</option>
                  <option value={45}>45+</option>
                  <option value={60}>60+</option>
                  <option value={72}>72+</option>
                </select>
              </label>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-400 pt-2 border-t border-[#152036]">
          <div className="flex flex-wrap items-center gap-3">
            <span>
              {isAr
                ? `عرض ${filtered.length} من أصل ${results.length} عملة`
                : `Showing ${filtered.length} of ${results.length} pairs`}
            </span>
            {filtered.length < results.length && (
              <button
                type="button"
                onClick={() => {
                  setSearch('');
                  setMinScore(0);
                  setHideExtended(false);
                }}
                className="px-3 py-1 rounded-lg bg-[#162238] hover:bg-[#1E2E4A] text-[#F0B90B] font-semibold border border-[#F0B90B]/40 transition-colors"
              >
                {isAr ? `إظهار كل النتائج (${results.length})` : `Show All Results (${results.length})`}
              </button>
            )}
          </div>
          <ImportanceLegend lang={lang} />
        </div>
      </section>

      {/* Empty State */}
      {filtered.length === 0 ? (
        <div className="bg-[#0B1220] border border-[#1B2942] rounded-xl p-10 text-center text-sm text-slate-400">
          {results.length === 0
            ? isAr
              ? 'اضغط «فحص الآن» لجلب البيانات اليومية (حتى 365 يوم) وتدفق السيولة الفوري من Binance.'
              : 'Click "Scan Now" to fetch live Binance Spot liquidity flow and up to 365 daily candles.'
            : isAr
              ? 'لا توجد عملات مطابقة للمرشح الحالي. يمكنك خفض الحد الأدنى للدرجة أو إظهار جميع المراحل.'
              : 'No coins match the active filter criteria. Try lowering the minimum score.'}
        </div>
      ) : activeTab === 'pump' ? (
        /* TAB 1: PRE-PUMP CANDIDATES GRID */
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {filtered.map((coin) => {
            const pc = coin.pumpCandidate!;
            const refs = coin.referenceLevels;
            const isWatch = watchlist.includes(coin.symbol);
            const stageColor =
              pc.stage === 'imminent_pump_setup'
                ? 'text-[#10B981]'
                : pc.stage === 'early_surge'
                  ? 'text-[#F0B90B]'
                  : pc.stage === 'already_pumped'
                    ? 'text-[#EF4444]'
                    : 'text-[#3B82F6]';

            const glowTier = getSetupGlowTier(coin);
            const winInfo = estimatePumpRemainingWindow(pc, nowMs, lang);
            const elapsed = getSignalElapsedInfo(coin.updatedAt, nowMs, lang);
            const winColor =
              winInfo.urgencyTone === 'emerald'
                ? 'text-[#10B981]'
                : winInfo.urgencyTone === 'amber'
                  ? 'text-[#F0B90B]'
                  : winInfo.urgencyTone === 'rose'
                    ? 'text-[#EF4444]'
                    : 'text-[#38BDF8]';
            const barColor =
              winInfo.urgencyTone === 'emerald'
                ? 'bg-[#10B981]'
                : winInfo.urgencyTone === 'amber'
                  ? 'bg-[#F0B90B]'
                  : winInfo.urgencyTone === 'rose'
                    ? 'bg-[#EF4444]'
                    : 'bg-[#38BDF8]';

            return (
              <article
                key={coin.symbol}
                className={`bg-[#0B1220] border rounded-xl flex flex-col divide-y divide-[#162238] transition-all duration-200 ${
                  glowTier === 'elite'
                    ? 'setup-glow-elite'
                    : glowTier === 'verified'
                      ? 'setup-glow-verified'
                      : 'border-[#1B2942] hover:border-[#324B75]'
                }`}
              >
                <div className="p-4 space-y-3">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5 text-[11px] mb-1">
                        <span className={`font-semibold truncate ${stageColor}`}>
                          {isAr ? pc.stageAr : pc.stageEn}
                        </span>
                        <span className="text-slate-600" aria-hidden="true">·</span>
                        <span className="font-mono text-slate-400 uppercase">
                          {pc.timeframe}
                        </span>
                        <span className="text-slate-600" aria-hidden="true">·</span>
                        <SetupImportanceIcon item={coin} lang={lang} size="xs" showLabel />
                      </div>
                      <div className="flex items-center gap-2">
                        <SetupImportanceIcon item={coin} lang={lang} size="md" />
                        <a
                          href={coin.binanceUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1.5 text-lg font-bold text-white hover:text-[#F0B90B] truncate"
                        >
                          <span className="truncate">{coin.symbol}</span>
                          <ExternalLink className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                        </a>
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      <div className="text-end me-1">
                        <div className={`text-xl font-bold font-mono tabular-nums leading-none ${stageColor}`}>
                          {pc.score}
                          <span className="text-xs text-slate-500 font-normal">/100</span>
                        </div>
                        <div className="text-[10px] text-slate-400 mt-1">
                          {isAr ? 'انضغاط BB:' : 'BB Squeeze:'}{' '}
                          <span className="text-white font-mono">P{pc.compressionPercentile}</span>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          handleCopy(`pump-${coin.symbol}`, buildCopyableSignalText(coin, lang))
                        }
                        className="p-2 rounded-lg border border-[#1B2942] text-slate-400 hover:text-[#F0B90B]"
                        title={isAr ? 'نسخ البيانات' : 'Copy setup'}
                      >
                        {copiedId === `pump-${coin.symbol}` ? (
                          <Check className="w-3.5 h-3.5 text-[#10B981]" />
                        ) : (
                          <Copy className="w-3.5 h-3.5" />
                        )}
                      </button>
                      <button
                        type="button"
                        onClick={() => onToggleWatchlist(coin.symbol)}
                        className={`p-2 rounded-lg border transition-colors ${
                          isWatch
                            ? 'border-[#F0B90B]/50 text-[#F0B90B] bg-[#F0B90B]/10'
                            : 'border-[#1B2942] text-slate-400 hover:text-white'
                        }`}
                      >
                        <Star className="w-3.5 h-3.5" fill={isWatch ? 'currentColor' : 'none'} />
                      </button>
                    </div>
                  </div>

                  <div className="flex items-end justify-between">
                    <div>
                      <div className="text-2xl font-bold font-mono tabular-nums text-white leading-none">
                        ${formatPrice(coin.price)}
                      </div>
                      <div className="text-[11px] font-mono tabular-nums text-slate-400 mt-1.5">
                        <span
                          className={
                            coin.priceChangePercent >= 0 ? 'text-[#10B981]' : 'text-[#EF4444]'
                          }
                        >
                          {formatPct(coin.priceChangePercent)}
                        </span>{' '}
                        · {formatCompactUsd(coin.quoteVolume)}
                      </div>
                    </div>

                    <div className="text-end font-mono tabular-nums">
                      <div className="text-[10px] text-slate-400 font-sans">
                        {isAr ? 'المسافة للمقاومة' : 'Dist. to Breakout'}
                      </div>
                      <div className="text-xs font-bold text-[#F0B90B]">
                        {pc.distanceToBreakoutPct >= 0 ? '+' : ''}
                        {pc.distanceToBreakoutPct.toFixed(2)}%
                      </div>
                    </div>
                  </div>

                  {/* Remaining Time / Pre-Pump Entry Window */}
                  <div className="rounded-lg bg-[#060A13] border border-[#162238] px-3 py-2 space-y-1.5">
                    <div className="flex items-center justify-between gap-2 text-[11px]">
                      <span className="text-slate-400 inline-flex items-center gap-1">
                        <Clock className="w-3 h-3 text-[#F0B90B] shrink-0" />
                        <span>{isAr ? 'كم بقي من الوقت:' : 'Time Remaining:'}</span>
                      </span>
                      <span className={`font-mono tabular-nums font-bold ${winColor}`}>
                        {winInfo.remainingCandleText}
                      </span>
                    </div>
                    <div className="h-1 bg-[#121D32] overflow-hidden">
                      <div
                        className={`h-full transition-all duration-500 ${barColor}`}
                        style={{ width: `${winInfo.remainingPct}%` }}
                      />
                    </div>
                    <div className="text-[10px] text-slate-300 truncate">
                      {winInfo.windowLabel}
                    </div>
                  </div>
                </div>

                {/* Telemetry Strip */}
                <div className="px-4 py-2.5 grid grid-cols-4 gap-2 text-[11px] font-mono tabular-nums bg-[#080E1A]">
                  <div>
                    <div className="text-slate-500 font-sans">
                      {isAr ? 'تراكم الحجم' : 'Vol Acc.'}
                    </div>
                    <div className="text-[#3B82F6] font-bold">
                      {pc.volumeAccumulationRatio.toFixed(2)}x
                    </div>
                  </div>
                  <div>
                    <div className="text-slate-500 font-sans">Taker Buy</div>
                    <div
                      className={`font-bold ${
                        pc.takerBuyPct >= 53 ? 'text-[#10B981]' : 'text-slate-200'
                      }`}
                    >
                      {pc.takerBuyPct.toFixed(1)}%
                    </div>
                  </div>
                  <div>
                    <div className="text-slate-500 font-sans">
                      {isAr ? 'تسارع صفقات' : 'Trades'}
                    </div>
                    <div className="text-white font-bold">
                      {pc.tradesSurgeRatio.toFixed(2)}x
                    </div>
                  </div>
                  <div>
                    <div className="text-slate-500 font-sans">Pre-Brk</div>
                    <div className="text-[#F0B90B] font-bold">{coin.preBreakout.score}</div>
                  </div>
                </div>

                {/* Reference Levels */}
                <div className="px-4 py-2.5 grid grid-cols-3 gap-2 text-[11px] font-mono tabular-nums">
                  <button
                    type="button"
                    onClick={() => handleCopy(`${coin.symbol}-e`, formatPrice(refs.entryPrice))}
                    className="text-start hover:opacity-80"
                  >
                    <div className="text-[10px] text-slate-500 font-sans">
                      {isAr ? 'منطقة الدخول' : 'Ref Entry'}
                    </div>
                    <div className="text-[#F0B90B] font-bold">${formatPrice(refs.entryPrice)}</div>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleCopy(`${coin.symbol}-s`, formatPrice(refs.stopLoss))}
                    className="text-start hover:opacity-80"
                  >
                    <div className="text-[10px] text-slate-500 font-sans">
                      {isAr ? 'إبطال / SL' : 'Invalidation'}
                    </div>
                    <div className="text-[#EF4444] font-bold">${formatPrice(refs.stopLoss)}</div>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleCopy(`${coin.symbol}-t1`, formatPrice(refs.tp1))}
                    className="text-end hover:opacity-80"
                  >
                    <div className="text-[10px] text-slate-500 font-sans">TP1 / TP2</div>
                    <div className="text-[#10B981] font-bold truncate">
                      ${formatPrice(refs.tp1)}
                    </div>
                  </button>
                </div>

                {/* Reasons & Warnings */}
                <div className="px-4 py-3 space-y-1 text-[11px]">
                  <ul className="space-y-0.5 text-slate-300">
                    {(isAr ? pc.reasonsAr : pc.reasonsEn).slice(0, 3).map((txt, idx) => (
                      <li key={idx} className="truncate">
                        ✓ {txt}
                      </li>
                    ))}
                  </ul>
                  {(isAr ? pc.warningsAr : pc.warningsEn)[0] && (
                    <div className="text-[#EF4444] truncate">
                      ⚠ {(isAr ? pc.warningsAr : pc.warningsEn)[0]}
                    </div>
                  )}
                </div>

                <div className="px-4 py-3 flex flex-wrap items-center justify-between gap-2 mt-auto">
                  <span className="text-[10px] font-mono tabular-nums text-slate-400">
                    {isAr ? 'وقت الصفقة:' : 'Signal:'} {formatTime(coin.updatedAt, lang)} · {elapsed.text}
                  </span>
                  <div className="flex flex-wrap items-center gap-1.5">
                    {onOpenAnalyst && (
                      <button
                        type="button"
                        onClick={() => onOpenAnalyst(coin.symbol, pc.timeframe)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#F0B90B]/15 hover:bg-[#F0B90B]/25 text-[#F0B90B] text-xs font-bold border border-[#F0B90B]/40"
                        title={isAr ? 'فتح في وضع المحلل المؤسسي' : 'Open in Analyst Mode'}
                      >
                        <Sparkles className="w-3.5 h-3.5 text-[#F0B90B]" />
                        <span>{isAr ? 'المحلل' : 'Analyst'}</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => onInspectSignal(coin.symbol)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#0D1628] hover:bg-[#16233D] text-slate-200 text-xs font-medium border border-[#243757]"
                    >
                      <SlidersHorizontal className="w-3.5 h-3.5 text-[#3B82F6]" />
                      <span>{isAr ? 'التفاصيل' : 'Inspect'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => onOpenChart(coin.symbol, pc.timeframe)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#162238] hover:bg-[#1E2E4A] text-xs text-white border border-[#283B5E]"
                    >
                      <LineChart className="w-3.5 h-3.5 text-[#F0B90B]" />
                      <span>{isAr ? `الشارت (${pc.timeframe})` : `Chart (${pc.timeframe})`}</span>
                    </button>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      ) : activeTab === 'matrix' ? (
        /* TAB 5: MULTI-HORIZON SIDE-BY-SIDE MATRIX TABLE */
        <section className="bg-[#0B1220] border border-[#1B2942] rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="bg-[#060A13] border-b border-[#1B2942] text-slate-400">
                  <th className="py-3 px-4 text-start">{isAr ? 'العملة' : 'Pair'}</th>
                  <th className="py-3 px-3 text-end">{isAr ? 'السعر' : 'Price'}</th>
                  <th className="py-3 px-3 text-end">24h %</th>
                  <th className="py-3 px-3 text-end">{isAr ? 'السيولة 24س' : '24h Liquidity'}</th>
                  <th className="py-3 px-3 text-end">{isAr ? 'بامب قريب' : 'Pre-Pump'}</th>
                  <th className="py-3 px-3 text-end">{isAr ? 'شهر (1M)' : '1M (30D)'}</th>
                  <th className="py-3 px-3 text-end">{isAr ? 'شهرين (2M)' : '2M (60D)'}</th>
                  <th className="py-3 px-3 text-end">{isAr ? 'عام (1Y)' : '1Y (365D)'}</th>
                  <th className="py-3 px-4 text-end">{isAr ? 'إجراءات' : 'Actions'}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#152036] font-mono tabular-nums">
                {filtered.map((coin) => {
                  const inv = coin.investmentOutlook;
                  const pc = coin.pumpCandidate;
                  const glowTier = getSetupGlowTier(coin);
                  return (
                    <tr
                      key={coin.symbol}
                      onClick={() => onInspectSignal(coin.symbol)}
                      className={`hover:bg-[#111C31] cursor-pointer transition-colors ${
                        glowTier === 'elite'
                          ? 'row-glow-elite'
                          : glowTier === 'verified'
                            ? 'row-glow-verified'
                            : ''
                      }`}
                    >
                      <td className="py-3 px-4 font-sans font-bold text-white">
                        <div className="flex items-center gap-2">
                          <SetupImportanceIcon item={coin} lang={lang} size="sm" />
                          <span>{coin.symbol}</span>
                          {inv && (
                            <span className="text-[10px] font-mono text-[#F0B90B]">
                              {inv.bestHorizon.toUpperCase()}
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="py-3 px-3 text-end text-white">
                        ${formatPrice(coin.price)}
                      </td>
                      <td
                        className={`py-3 px-3 text-end font-semibold ${
                          coin.priceChangePercent >= 0 ? 'text-[#10B981]' : 'text-[#EF4444]'
                        }`}
                      >
                        {formatPct(coin.priceChangePercent)}
                      </td>
                      <td className="py-3 px-3 text-end text-slate-300">
                        {formatCompactUsd(coin.quoteVolume)}
                      </td>
                      <td className="py-3 px-3 text-end font-bold text-[#F0B90B]">
                        {pc ? `${pc.score}/100` : '—'}
                      </td>
                      <td className="py-3 px-3 text-end font-bold text-[#10B981]">
                        {inv ? `${inv.horizons['1m'].score}/100` : '—'}
                      </td>
                      <td className="py-3 px-3 text-end font-bold text-[#3B82F6]">
                        {inv ? `${inv.horizons['2m'].score}/100` : '—'}
                      </td>
                      <td className="py-3 px-3 text-end font-bold text-[#06B6D4]">
                        {inv ? `${inv.horizons['1y'].score}/100` : '—'}
                      </td>
                      <td
                        className="py-3 px-4 text-end font-sans"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <button
                          type="button"
                          onClick={() => onOpenChart(coin.symbol, '1d')}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-[#162238] border border-[#283B5E] text-white hover:bg-[#1E2E4A]"
                        >
                          <LineChart className="w-3 h-3 text-[#F0B90B]" />
                          <span>1D</span>
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>
      ) : (
        /* TABS 2, 3, 4: INVESTMENT HORIZON CARDS (1M, 2M, 1Y) */
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {filtered.map((coin) => {
            const inv = coin.investmentOutlook!;
            const ev = inv.horizons[activeTab as InvestmentHorizonId];
            const isWatch = watchlist.includes(coin.symbol);
            const scoreColor =
              ev.score >= 75
                ? 'text-[#10B981]'
                : ev.score >= 58
                  ? 'text-[#3B82F6]'
                  : 'text-[#F0B90B]';

            const glowTier = getSetupGlowTier(coin);

            return (
              <article
                key={coin.symbol}
                className={`bg-[#0B1220] border rounded-xl flex flex-col divide-y divide-[#162238] transition-all duration-200 ${
                  glowTier === 'elite'
                    ? 'setup-glow-elite'
                    : glowTier === 'verified'
                      ? 'setup-glow-verified'
                      : 'border-[#1B2942] hover:border-[#324B75]'
                }`}
              >
                <div className="p-4 space-y-3">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5 text-[11px] mb-1">
                        <span className={`font-semibold truncate ${scoreColor}`}>
                          {isAr ? ev.suitabilityAr : ev.suitabilityEn}
                        </span>
                        <span className="text-slate-600" aria-hidden="true">·</span>
                        <span className="font-mono text-slate-400">
                          {horizonTitle(ev.horizon)}
                        </span>
                        <span className="text-slate-600" aria-hidden="true">·</span>
                        <SetupImportanceIcon item={coin} lang={lang} size="xs" showLabel />
                      </div>
                      <div className="flex items-center gap-2">
                        <SetupImportanceIcon item={coin} lang={lang} size="md" />
                        <a
                          href={coin.binanceUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1.5 text-lg font-bold text-white hover:text-[#F0B90B] truncate"
                        >
                          <span className="truncate">{coin.symbol}</span>
                          <ExternalLink className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                        </a>
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      <div className="text-end me-1">
                        <div className={`text-xl font-bold font-mono tabular-nums leading-none ${scoreColor}`}>
                          {ev.score}
                          <span className="text-xs text-slate-500 font-normal">/100</span>
                        </div>
                        <div className="text-[10px] text-slate-400 font-mono mt-1">
                          {inv.dailyBarsAnalyzed}D {isAr ? 'شمعة يومية' : 'bars'}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => onToggleWatchlist(coin.symbol)}
                        className={`p-2 rounded-lg border transition-colors ${
                          isWatch
                            ? 'border-[#F0B90B]/50 text-[#F0B90B] bg-[#F0B90B]/10'
                            : 'border-[#1B2942] text-slate-400 hover:text-white'
                        }`}
                      >
                        <Star className="w-3.5 h-3.5" fill={isWatch ? 'currentColor' : 'none'} />
                      </button>
                    </div>
                  </div>

                  <div className="flex items-end justify-between">
                    <div>
                      <div className="text-2xl font-bold font-mono tabular-nums text-white leading-none">
                        ${formatPrice(coin.price)}
                      </div>
                      <div className="text-[11px] text-slate-400 mt-1.5">
                        {isAr ? inv.liquidityTierAr : inv.liquidityTierEn} ·{' '}
                        <span className="font-mono">{formatCompactUsd(coin.quoteVolume)}</span>
                      </div>
                    </div>
                    <div className="text-end font-mono tabular-nums">
                      <div className="text-[10px] text-slate-400 font-sans">
                        {isAr ? 'أداء الفترة' : 'Period Return'}
                      </div>
                      <div
                        className={`text-xs font-bold ${
                          ev.periodReturnPct >= 0 ? 'text-[#10B981]' : 'text-[#EF4444]'
                        }`}
                      >
                        {formatPct(ev.periodReturnPct)}
                      </div>
                    </div>
                  </div>
                </div>

                {/* Structural Metrics */}
                <div className="px-4 py-2.5 grid grid-cols-3 gap-2 text-[11px] font-mono tabular-nums bg-[#080E1A]">
                  <div>
                    <div className="text-slate-500 font-sans">
                      {isAr ? 'التراجع عن القمة' : 'Off High'}
                    </div>
                    <div className="text-slate-200 font-bold">
                      {ev.drawdownFromHighPct.toFixed(1)}%
                    </div>
                  </div>
                  <div>
                    <div className="text-slate-500 font-sans">
                      {isAr ? 'استقرار التذبذب' : 'Stability'}
                    </div>
                    <div className="text-[#3B82F6] font-bold">
                      {ev.volatilityStability}/100
                    </div>
                  </div>
                  <div>
                    <div className="text-slate-500 font-sans">
                      {isAr ? 'هيكلة EMA' : 'EMA Trend'}
                    </div>
                    <div
                      className={`font-bold ${
                        ev.emaStructureAligned ? 'text-[#10B981]' : 'text-[#F0B90B]'
                      }`}
                    >
                      {ev.emaStructureAligned
                        ? isAr
                          ? 'صاعد متماسك'
                          : 'Aligned'
                        : isAr
                          ? 'طور تجميع'
                          : 'Basing'}
                    </div>
                  </div>
                </div>

                {/* DCA Zone / Horizon Target / Macro Stop */}
                <div className="px-4 py-2.5 grid grid-cols-3 gap-2 text-[11px] font-mono tabular-nums">
                  <button
                    type="button"
                    onClick={() =>
                      handleCopy(`${coin.symbol}-dca`, formatPrice(ev.accumulationZonePrice))
                    }
                    className="text-start hover:opacity-80"
                  >
                    <div className="text-[10px] text-slate-500 font-sans">
                      {isAr ? 'منطقة التجميع' : 'DCA Zone'}
                    </div>
                    <div className="text-[#F0B90B] font-bold">
                      ${formatPrice(ev.accumulationZonePrice)}
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() =>
                      handleCopy(`${coin.symbol}-ht`, formatPrice(ev.horizonRefTarget))
                    }
                    className="text-start hover:opacity-80"
                  >
                    <div className="text-[10px] text-slate-500 font-sans">
                      {isAr ? 'هدف الأفق المرجعي' : 'Horizon Ref'}
                    </div>
                    <div className="text-[#10B981] font-bold">
                      ${formatPrice(ev.horizonRefTarget)}{' '}
                      <span className="text-[10px] text-slate-400">
                        ({pctDiffLabel(ev.horizonRefTarget, coin.price)})
                      </span>
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() =>
                      handleCopy(`${coin.symbol}-hs`, formatPrice(ev.horizonStopRef))
                    }
                    className="text-end hover:opacity-80"
                  >
                    <div className="text-[10px] text-slate-500 font-sans">
                      {isAr ? 'حد الإبطال الماكرو' : 'Macro Stop'}
                    </div>
                    <div className="text-[#EF4444] font-bold">
                      ${formatPrice(ev.horizonStopRef)}
                    </div>
                  </button>
                </div>

                {/* Reasons & Risks */}
                <div className="px-4 py-3 space-y-1 text-[11px]">
                  <ul className="space-y-0.5 text-slate-300">
                    {(isAr ? ev.reasonsAr : ev.reasonsEn).map((r, i) => (
                      <li key={i} className="truncate">
                        ✓ {r}
                      </li>
                    ))}
                  </ul>
                  {(isAr ? ev.risksAr : ev.risksEn)[0] && (
                    <div className="text-[#EF4444] truncate">
                      ⚠ {(isAr ? ev.risksAr : ev.risksEn)[0]}
                    </div>
                  )}
                </div>

                {/* Other Horizons Quick Comparison Footer */}
                <div className="px-4 py-3 flex flex-wrap items-center justify-between gap-2 mt-auto">
                  <div className="flex flex-wrap items-center gap-2 text-[10px] font-mono tabular-nums text-slate-400">
                    <span>1M:{inv.horizons['1m'].score}</span>
                    <span>·</span>
                    <span>2M:{inv.horizons['2m'].score}</span>
                    <span>·</span>
                    <span>1Y:{inv.horizons['1y'].score}</span>
                    <span>·</span>
                    <span className="text-[#10B981]">
                      {getCandleRemainingInfo('1d', nowMs, lang).text}
                    </span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    {onOpenAnalyst && (
                      <button
                        type="button"
                        onClick={() => onOpenAnalyst(coin.symbol, '1d')}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#F0B90B]/15 hover:bg-[#F0B90B]/25 text-[#F0B90B] text-xs font-bold border border-[#F0B90B]/40"
                        title={isAr ? 'فتح في وضع المحلل المؤسسي' : 'Open in Analyst Mode'}
                      >
                        <Sparkles className="w-3.5 h-3.5 text-[#F0B90B]" />
                        <span>{isAr ? 'المحلل' : 'Analyst'}</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => onInspectSignal(coin.symbol)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#0D1628] hover:bg-[#16233D] text-slate-200 text-xs font-medium border border-[#243757]"
                    >
                      <SlidersHorizontal className="w-3.5 h-3.5 text-[#3B82F6]" />
                      <span>{isAr ? 'التفاصيل' : 'Inspect'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => onOpenChart(coin.symbol, '1d')}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#162238] hover:bg-[#1E2E4A] text-xs text-white border border-[#283B5E]"
                    >
                      <LineChart className="w-3.5 h-3.5 text-[#F0B90B]" />
                      <span>{isAr ? 'الشارت (1D)' : 'Chart (1D)'}</span>
                    </button>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
};
