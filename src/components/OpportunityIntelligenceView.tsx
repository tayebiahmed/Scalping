import React, { useMemo, useState } from 'react';
import {
  Activity,
  ArrowUpRight,
  BarChart3,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Compass,
  ExternalLink,
  Filter,
  Flame,
  Layers,
  LineChart,
  Play,
  Radar,
  RefreshCw,
  Search,
  Shield,
  SlidersHorizontal,
  Square,
  Target,
  TrendingUp,
  XCircle,
} from 'lucide-react';
import type {
  BtcRegimeSnapshot,
  Language,
  Timeframe,
  UnifiedScanResult,
} from '../engine/types.ts';
import { formatDateTime, formatPrice, formatCompactUsd } from '../utils/format.ts';

interface OpportunityIntelligenceViewProps {
  results: UnifiedScanResult[];
  progress: {
    running: boolean;
    scanned: number;
    total: number;
    lastCompletedAt: number | null;
    lastError: string | null;
  };
  btcRegime: BtcRegimeSnapshot | null;
  watchlist: string[];
  lang: Language;
  onRunScan: () => void;
  onStopScan: () => void;
  onOpenChart: (symbol: string, tf?: Timeframe) => void;
  onOpenPaperTrade?: (coin: UnifiedScanResult) => void;
  onToggleWatchlist: (symbol: string) => void;
  readOnly?: boolean;
}

export const OpportunityIntelligenceView: React.FC<OpportunityIntelligenceViewProps> = ({
  results,
  progress,
  btcRegime,
  watchlist,
  lang,
  onRunScan,
  onStopScan,
  onOpenChart,
  onOpenPaperTrade,
  onToggleWatchlist,
  readOnly = false,
}) => {
  const isAr = lang === 'ar';
  const [searchQuery, setSearchQuery] = useState('');
  const [filterCategory, setFilterCategory] = useState<'all' | 'elite' | 'prepump' | 'scalp' | 'breakout'>('all');
  const [sortBy, setSortBy] = useState<'score' | 'volume' | 'momentum' | 'liquidity'>('score');
  const [expandedCardSymbol, setExpandedCardSymbol] = useState<string | null>(null);
  const [viewMode, setViewMode] = useState<'cards' | 'table'>('cards');

  const filteredResults = useMemo(() => {
    let list = [...results];
    if (searchQuery.trim()) {
      const q = searchQuery.trim().toUpperCase();
      list = list.filter((r) => r.symbol.includes(q) || r.baseAsset.includes(q));
    }

    if (filterCategory === 'elite') {
      list = list.filter((r) => (r.reliabilityScore ?? r.totalScore) >= 72 && r.riskLevel !== 'high');
    } else if (filterCategory === 'prepump') {
      list = list.filter((r) => r.pumpCandidate && !r.pumpCandidate.alreadyExtended);
    } else if (filterCategory === 'scalp') {
      list = list.filter((r) => (r.scalping?.score ?? 0) >= 65 || (r.scalpingExplosion?.score ?? 0) >= 65);
    } else if (filterCategory === 'breakout') {
      list = list.filter((r) => (r.breakout?.score ?? 0) >= 65 && r.breakout?.phase !== 'false_breakout_risk');
    }

    return list.sort((a, b) => {
      if (sortBy === 'volume') return b.quoteVolume - a.quoteVolume;
      if (sortBy === 'momentum') return (b.momentum?.score ?? 0) - (a.momentum?.score ?? 0);
      if (sortBy === 'liquidity') return (b.primaryIndicators?.volumeRatio20 ?? 0) - (a.primaryIndicators?.volumeRatio20 ?? 0);
      return (b.reliabilityScore ?? b.totalScore) - (a.reliabilityScore ?? a.totalScore);
    });
  }, [results, searchQuery, filterCategory, sortBy]);

  const kpis = useMemo(() => {
    const monitored = results.length;
    const qualified = results.filter((r) => (r.reliabilityScore ?? r.totalScore) >= 65 && r.riskLevel !== 'high').length;
    const earlySignals = results.filter((r) => r.earlyDetection?.classification === 'Near Breakout' || r.ignition?.stage === 'ignition_entry' || r.ignition?.stage === 'pre_ignition').length;
    const eliteCount = results.filter((r) => (r.reliabilityScore ?? r.totalScore) >= 75 && r.riskLevel !== 'high').length;
    return { monitored, qualified, earlySignals, eliteCount };
  }, [results]);

  const pipelineStages = [
    { id: 1, nameAr: 'اكتشاف أزواج Binance Spot', nameEn: 'Spot Discovery', status: results.length > 0 ? 'completed' : progress.running ? 'in_progress' : 'waiting', descAr: 'فحص مجمع أزواج USDT النشطة', descEn: 'Active USDT pairs enumeration' },
    { id: 2, nameAr: 'تحليل السيولة وحجم التداول', nameEn: 'Liquidity & Volume', status: results.length > 0 ? 'completed' : progress.running ? 'in_progress' : 'waiting', descAr: 'فلترة الحد الأدنى للسيولة ($1M+)', descEn: 'Minimum liquidity gates ($1M+)' },
    { id: 3, nameAr: 'تحليل السبريد وعمق الطلبات', nameEn: 'Spread & Order Book', status: results.length > 0 ? 'completed' : progress.running ? 'in_progress' : 'waiting', descAr: 'فحص الفارق السعري ودفتر العروض', descEn: 'Spread check & orderbook depth' },
    { id: 4, nameAr: 'ضغط الشراء والبيع (Taker/CVD)', nameEn: 'Taker Flow & CVD', status: results.length > 0 ? 'completed' : progress.running ? 'in_progress' : 'waiting', descAr: 'رصد هيمنة المشترين الفعليين', descEn: 'Buyer dominance verification' },
    { id: 5, nameAr: 'رصد نشاط الحيتان والجدران', nameEn: 'Whales & Walls', status: results.length > 0 ? 'completed' : progress.running ? 'in_progress' : 'waiting', descAr: 'كشف الجدران الضخمة والصفقات الكبيرة', descEn: 'Large orders & wall detection' },
    { id: 6, nameAr: 'الفوليوم غير المعتاد والتجميع', nameEn: 'Unusual Volume', status: results.length > 0 ? 'completed' : progress.running ? 'in_progress' : 'waiting', descAr: 'قياس تضاعف حجم التداول 20س', descEn: 'Volume surge ratio vs 20 SMA' },
    { id: 7, nameAr: 'الانضغاط والاختراقات الحقيقية', nameEn: 'Compression & Breakout', status: results.length > 0 ? 'completed' : progress.running ? 'in_progress' : 'waiting', descAr: 'استبعاد الاختراقات الوهمية', descEn: 'False breakout filter' },
    { id: 8, nameAr: 'اتجاه BTC والأطر المتعددة', nameEn: 'BTC & MTF Alignment', status: results.length > 0 ? 'completed' : progress.running ? 'in_progress' : 'waiting', descAr: 'مطابقة اتجاه 5م، 15م، 1س', descEn: 'Multi-timeframe sync (5m,15m,1h)' },
    { id: 9, nameAr: 'توافق الاستراتيجيات', nameEn: 'Strategy Confluence', status: results.length > 0 ? 'completed' : progress.running ? 'in_progress' : 'waiting', descAr: 'تقاطع إشارات السكالبينغ والزخم', descEn: 'Scalping & momentum confluence' },
    { id: 10, nameAr: 'الترتيب وإرسال النتائج', nameEn: 'Ranking & Dispatch', status: results.length > 0 ? 'completed' : progress.running ? 'in_progress' : 'waiting', descAr: 'تحديث قائمة الفرص الذكية والماسح', descEn: 'Dispatching top opportunities' },
  ];

  return (
    <div dir={isAr ? 'rtl' : 'ltr'} className="space-y-6">
      {/* 1. Header & Controls */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="space-y-1 min-w-0">
          <div className="flex items-center gap-2.5">
            <Compass className="w-5 h-5 text-sky-400 shrink-0" />
            <h2 className="text-lg sm:text-xl font-bold text-white tracking-tight">
              {isAr ? 'مركز اكتشاف الفرص الذكية (Opportunity Intelligence)' : 'Opportunity Intelligence Center'}
            </h2>
          </div>
          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-400 font-mono">
            <span>{isAr ? 'فحص مستمر لأزواج Binance Spot' : 'Continuous Binance Spot Monitoring'}</span>
            <span aria-hidden="true">·</span>
            <span>
              {progress.lastCompletedAt
                ? `${isAr ? 'آخر فحص:' : 'Last scan:'} ${formatDateTime(progress.lastCompletedAt, lang)}`
                : isAr ? 'بانتظار الفحص الأول' : 'Pending first scan'}
            </span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          {!readOnly && (
            progress.running ? (
              <button
                type="button"
                onClick={onStopScan}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg border border-rose-500/50 bg-rose-500/15 text-rose-200 hover:bg-rose-500/25 text-xs font-semibold whitespace-nowrap"
              >
                <Square className="w-3.5 h-3.5 fill-current" />
                <span>{isAr ? 'إيقاف الفحص' : 'Stop Scan'}</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={onRunScan}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-bold whitespace-nowrap transition-colors"
              >
                <Play className="w-3.5 h-3.5 fill-current" />
                <span>{isAr ? 'بدء الفحص الشامل' : 'Start Full Scan'}</span>
              </button>
            )
          )}

          <div className="flex items-center gap-1 bg-[#0B1220] border border-[#1E293B] rounded-lg p-1">
            <button
              type="button"
              onClick={() => setViewMode('cards')}
              className={`px-3 py-1.5 rounded-md text-xs font-semibold transition-colors ${
                viewMode === 'cards' ? 'bg-[#162235] text-white shadow-sm' : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              {isAr ? 'بطاقات ذكية' : 'Smart Cards'}
            </button>
            <button
              type="button"
              onClick={() => setViewMode('table')}
              className={`px-3 py-1.5 rounded-md text-xs font-semibold transition-colors ${
                viewMode === 'table' ? 'bg-[#162235] text-white shadow-sm' : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              {isAr ? 'جدول النتائج' : 'Table View'}
            </button>
          </div>
        </div>
      </div>

      {/* 2. Top KPI Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 font-mono tabular-nums">
        <div className="rounded-xl border border-[#1E293B] bg-[#0B1220] p-4">
          <div className="text-xs font-sans text-slate-400">{isAr ? 'أزواج Spot الممسوحة' : 'Monitored Pairs'}</div>
          <div className="mt-1 text-2xl font-bold text-white">{kpis.monitored}</div>
          <div className="text-[11px] text-sky-400 mt-1">{isAr ? 'نشطة على Binance' : 'Active on Binance'}</div>
        </div>

        <div className="rounded-xl border border-[#1E293B] bg-[#0B1220] p-4">
          <div className="text-xs font-sans text-slate-400">{isAr ? 'المجتازة للفلاتر' : 'Qualified Setups'}</div>
          <div className="mt-1 text-2xl font-bold text-emerald-400">{kpis.qualified}</div>
          <div className="text-[11px] text-emerald-300 mt-1">{isAr ? 'توافق السيولة والزخم' : 'Liquidity & Momentum OK'}</div>
        </div>

        <div className="rounded-xl border border-[#1E293B] bg-[#0B1220] p-4">
          <div className="text-xs font-sans text-slate-400">{isAr ? 'الإشارات المبكرة' : 'Early Signals'}</div>
          <div className="mt-1 text-2xl font-bold text-amber-300">{kpis.earlySignals}</div>
          <div className="text-[11px] text-amber-200 mt-1">{isAr ? 'تجميع واختراق مبكر' : 'Accumulation / Pre-Breakout'}</div>
        </div>

        <div className="rounded-xl border border-[#1E293B] bg-[#0B1220] p-4">
          <div className="text-xs font-sans text-slate-400">{isAr ? 'الفرص المميزة (Elite)' : 'Elite Opportunities'}</div>
          <div className="mt-1 text-2xl font-bold text-sky-300">{kpis.eliteCount}</div>
          <div className="text-[11px] text-sky-200 mt-1">{isAr ? 'تقييم 75+ بدون مخاطرة عالية' : 'Rating 75+ Low Risk'}</div>
        </div>
      </div>

      {/* 3. Visual Pipeline Stages */}
      <section className="rounded-xl border border-[#1E293B] bg-[#0B1220] p-5 space-y-4">
        <div className="flex items-center justify-between border-b border-[#182436] pb-3">
          <div className="flex items-center gap-2">
            <Activity className={`w-4 h-4 ${progress.running ? 'text-emerald-400 animate-pulse' : 'text-sky-400'}`} />
            <h3 className="text-sm font-bold text-white">
              {isAr ? 'مراحل الفحص والتحليل الآلي (10 خطوات)' : 'Automated 10-Stage Pipeline'}
            </h3>
          </div>
          <span className="font-mono text-xs text-slate-400">
            {progress.running ? `${progress.scanned}/${progress.total} scanned` : isAr ? 'مكتمل ومستقر' : 'Idle / Ready'}
          </span>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-5 lg:grid-cols-10 gap-2 font-mono text-xs">
          {pipelineStages.map((st) => (
            <div
              key={st.id}
              className={`rounded-lg border p-2.5 space-y-1 flex flex-col justify-between ${
                st.status === 'completed'
                  ? 'border-emerald-500/35 bg-emerald-500/10 text-emerald-200'
                  : st.status === 'in_progress'
                    ? 'border-sky-500/50 bg-sky-500/15 text-sky-200 animate-pulse'
                    : 'border-[#162235] bg-[#070D17] text-slate-500'
              }`}
            >
              <div className="flex items-center justify-between">
                <span className="text-[10px] font-bold">#{st.id}</span>
                {st.status === 'completed' ? (
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />
                ) : (
                  <div className="w-2 h-2 rounded-full bg-slate-600" />
                )}
              </div>
              <div className="font-sans font-semibold text-[11px] leading-tight truncate">
                {isAr ? st.nameAr : st.nameEn}
              </div>
              <div className="text-[10px] text-slate-400 truncate font-sans">
                {isAr ? st.descAr : st.descEn}
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* 4. Interactive Filters, Search & Sorting Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3 bg-[#0B1220] border border-[#1E293B] rounded-xl p-4">
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative">
            <Search className="absolute start-3 top-2.5 w-4 h-4 text-slate-500" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={isAr ? 'بحث برمز العملة (مثال: SOL)...' : 'Search symbol (e.g. SOL)...'}
              className="bg-[#070D17] border border-[#1E2D47] rounded-lg ps-9 pe-4 py-2 text-xs font-mono text-white placeholder-slate-500 outline-none w-48 sm:w-64"
            />
          </div>

          <div className="flex flex-wrap items-center gap-1 bg-[#070D17] border border-[#1E2D47] rounded-lg p-1">
            {[
              { id: 'all', ar: 'الكل', en: 'All' },
              { id: 'elite', ar: 'مميزة (Elite)', en: 'Elite' },
              { id: 'prepump', ar: 'ما قبل الانفجار', en: 'Pre-Pump' },
              { id: 'scalp', ar: 'سكالبينغ', en: 'Scalping' },
              { id: 'breakout', ar: 'اختراقات', en: 'Breakouts' },
            ].map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setFilterCategory(tab.id as typeof filterCategory)}
                className={`px-3 py-1 rounded text-xs font-semibold transition-colors whitespace-nowrap ${
                  filterCategory === tab.id ? 'bg-[#162235] text-white shadow-sm' : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                {isAr ? tab.ar : tab.en}
              </button>
            ))}
          </div>
        </div>

        <div className="flex items-center gap-2">
          <span className="text-xs text-slate-400">{isAr ? 'ترتيب حسب:' : 'Sort by:'}</span>
          <select
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as typeof sortBy)}
            className="bg-[#070D17] border border-[#1E2D47] rounded-lg px-3 py-2 text-xs font-mono text-white outline-none"
          >
            <option value="score">{isAr ? 'تقييم الجودة (Score)' : 'Quality Score'}</option>
            <option value="volume">{isAr ? 'حجم التداول (Volume)' : '24h Volume'}</option>
            <option value="momentum">{isAr ? 'الزخم الصاعد (Momentum)' : 'Momentum'}</option>
            <option value="liquidity">{isAr ? 'تضاعف السيولة (Volume Ratio)' : 'Volume Surge'}</option>
          </select>
        </div>
      </div>

      {/* 5. Smart Cards View vs Table View */}
      {filteredResults.length === 0 ? (
        <div className="rounded-xl border border-dashed border-[#1E2D47] bg-[#0B1220] p-12 text-center space-y-3">
          <Compass className="w-8 h-8 text-slate-500 mx-auto" />
          <div className="text-sm font-semibold text-white">
            {isAr ? 'لا توجد عملات مطابقة لمعايير البحث الحالية' : 'No currencies matching current filters'}
          </div>
          <p className="text-xs text-slate-400 max-w-sm mx-auto">
            {isAr ? 'جرب تغيير فلاتر التصنيف أو اضغط "بدء الفحص الشامل" لتحديث البيانات من Binance.' : 'Try adjusting your filters or click "Start Full Scan" to load live market data.'}
          </p>
        </div>
      ) : viewMode === 'cards' ? (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {filteredResults.map((coin) => {
            const score = Math.round(coin.reliabilityScore ?? coin.totalScore);
            const isExpanded = expandedCardSymbol === coin.symbol;
            const isBookmarked = watchlist.includes(coin.symbol);
            const isPump = Boolean(coin.pumpCandidate && !coin.pumpCandidate.alreadyExtended);

            return (
              <article
                key={coin.symbol}
                className="rounded-xl border border-[#1E293B] bg-[#0B1220] p-5 space-y-4 hover:border-sky-500/40 transition-colors flex flex-col justify-between"
              >
                <div className="space-y-3">
                  <div className="flex items-start justify-between gap-3">
                    <div className="space-y-1 min-w-0">
                      <div className="flex items-center gap-2">
                        <h4 className="font-mono text-lg font-bold text-white tracking-tight">
                          {coin.symbol}
                        </h4>
                        <span className="text-xs font-mono text-sky-300">· {coin.earlyDetection?.timeframe || '15m'}</span>
                        {isPump && (
                          <span className="text-[11px] font-bold text-[#F0B90B]">
                            · PRE-PUMP
                          </span>
                        )}
                      </div>
                      <div className="text-xs text-slate-400 truncate">
                        {isAr ? coin.gradeAr || coin.gradeEn : coin.gradeEn}
                      </div>
                    </div>

                    <div className="text-end font-mono tabular-nums shrink-0">
                      <div className="text-xl font-bold text-emerald-400">{score}/100</div>
                      <div className="text-xs text-slate-400 mt-0.5">${formatPrice(coin.price)}</div>
                    </div>
                  </div>

                  <div className="grid grid-cols-3 gap-2 text-xs font-mono tabular-nums border-y border-[#142033] py-2.5">
                    <div>
                      <div className="text-[10px] text-slate-500">{isAr ? 'السيولة (Vol)' : 'Volume'}</div>
                      <div className="text-white font-semibold mt-0.5">{formatCompactUsd(coin.quoteVolume)}</div>
                    </div>
                    <div>
                      <div className="text-[10px] text-slate-500">{isAr ? 'السبريد' : 'Spread'}</div>
                      <div className="text-sky-300 font-semibold mt-0.5">
                        {coin.ignition?.spreadPct !== null && coin.ignition?.spreadPct !== undefined
                          ? `${coin.ignition.spreadPct.toFixed(2)}%`
                          : '<0.05%'}
                      </div>
                    </div>
                    <div>
                      <div className="text-[10px] text-slate-500">{isAr ? 'ضغط الشراء' : 'Buyer Flow'}</div>
                      <div className="text-emerald-300 font-semibold mt-0.5">
                        {(coin.ignition?.takerBuyPct ?? 50).toFixed(0)}%
                      </div>
                    </div>
                  </div>

                  <div className="space-y-1.5 text-xs text-slate-300">
                    <div className="text-[11px] text-slate-400 font-medium">
                      {isAr ? 'أسباب الترشيح والتحليل الذكي:' : 'Intelligence Rationale:'}
                    </div>
                    <p className="text-xs text-slate-200 leading-relaxed font-sans">
                      {isAr
                        ? coin.appearanceReasonsAr?.[0] || 'توافق فني وعالي السيولة على أزواج Spot'
                        : coin.appearanceReasonsEn?.[0] || 'High confluence & strong Spot buyer flow'}
                    </p>
                  </div>

                  {isExpanded && (
                    <div className="space-y-3 pt-2 border-t border-[#142033] text-xs font-mono">
                      <div className="grid grid-cols-2 gap-2">
                        <div className="rounded bg-[#070D17] p-2 border border-[#162235]">
                          <div className="text-[10px] text-slate-500">{isAr ? 'مؤشر RSI' : 'RSI'}</div>
                          <div className="text-white font-bold mt-0.5">{(coin.primaryIndicators?.rsi ?? 50).toFixed(1)}</div>
                        </div>
                        <div className="rounded bg-[#070D17] p-2 border border-[#162235]">
                          <div className="text-[10px] text-slate-500">{isAr ? 'تضاعف الفوليوم' : 'Vol Surge'}</div>
                          <div className="text-emerald-400 font-bold mt-0.5">{(coin.primaryIndicators?.volumeRatio20 ?? 1).toFixed(1)}x</div>
                        </div>
                      </div>
                      <div className="text-[11px] text-slate-400 font-sans">
                        {isAr
                          ? `الاتجاه العام: ${coin.mtf?.aligned ? 'متوافق تماماً (5م·15م·1س)' : 'تحت المراجعة'} · مستوى المخاطرة: ${coin.riskLevel}`
                          : `MTF Trend: ${coin.mtf?.aligned ? 'Aligned (5m·15m·1h)' : 'Review'} · Risk: ${coin.riskLevel}`}
                      </div>
                    </div>
                  )}
                </div>

                <div className="flex items-center justify-between gap-2 pt-2 border-t border-[#182436]">
                  <button
                    type="button"
                    onClick={() => setExpandedCardSymbol(isExpanded ? null : coin.symbol)}
                    className="inline-flex items-center gap-1 text-xs text-slate-400 hover:text-white transition-colors"
                  >
                    <span>{isExpanded ? (isAr ? 'إخفاء التفاصيل' : 'Less') : (isAr ? 'تفاصيل متقدمة' : 'Details')}</span>
                    {isExpanded ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                  </button>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => onOpenChart(coin.symbol, coin.earlyDetection?.timeframe)}
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-[#24344D] text-xs font-medium text-sky-300 hover:border-sky-400/50"
                    >
                      <LineChart className="w-3.5 h-3.5" />
                      <span>{isAr ? 'الشارت' : 'Chart'}</span>
                    </button>
                    {!readOnly && onOpenPaperTrade && (
                      <button
                        type="button"
                        onClick={() => onOpenPaperTrade(coin)}
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-emerald-500/15 border border-emerald-500/40 text-xs font-bold text-emerald-300 hover:bg-emerald-500/25"
                      >
                        <span>{isAr ? 'تجربة Spot' : 'Spot Trade'}</span>
                      </button>
                    )}
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      ) : (
        <div className="rounded-xl border border-[#1E293B] bg-[#0B1220] overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-start font-mono text-xs">
              <thead className="bg-[#070D17] border-b border-[#182436] text-slate-400">
                <tr>
                  <th className="p-3.5 text-start">{isAr ? 'الزوج' : 'Pair'}</th>
                  <th className="p-3.5 text-end">{isAr ? 'السعر' : 'Price'}</th>
                  <th className="p-3.5 text-end">{isAr ? 'السيولة' : 'Volume'}</th>
                  <th className="p-3.5 text-end">{isAr ? 'السبريد' : 'Spread'}</th>
                  <th className="p-3.5 text-end">{isAr ? 'ضغط الشراء' : 'Buyer Flow'}</th>
                  <th className="p-3.5 text-end">{isAr ? 'التقييم' : 'Score'}</th>
                  <th className="p-3.5 text-center">{isAr ? 'الإجراء' : 'Action'}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#142033]">
                {filteredResults.map((coin) => {
                  const score = Math.round(coin.reliabilityScore ?? coin.totalScore);
                  return (
                    <tr key={coin.symbol} className="hover:bg-[#0F1B2E] transition-colors">
                      <td className="p-3.5 font-bold text-white">
                        {coin.symbol}
                        <span className="text-sky-300 font-normal ms-2">· {coin.earlyDetection?.timeframe || '15m'}</span>
                      </td>
                      <td className="p-3.5 text-end text-slate-200">${formatPrice(coin.price)}</td>
                      <td className="p-3.5 text-end text-slate-300">{formatCompactUsd(coin.quoteVolume)}</td>
                      <td className="p-3.5 text-end text-sky-300">
                        {coin.ignition?.spreadPct !== null && coin.ignition?.spreadPct !== undefined
                          ? `${coin.ignition.spreadPct.toFixed(2)}%`
                          : '<0.05%'}
                      </td>
                      <td className="p-3.5 text-end text-emerald-300 font-semibold">
                        {(coin.ignition?.takerBuyPct ?? 50).toFixed(0)}%
                      </td>
                      <td className="p-3.5 text-end text-emerald-400 font-bold">{score}/100</td>
                      <td className="p-3.5 text-center space-x-2">
                        <button
                          type="button"
                          onClick={() => onOpenChart(coin.symbol, coin.earlyDetection?.timeframe)}
                          className="px-2.5 py-1 rounded bg-[#162235] text-sky-300 hover:text-white"
                        >
                          {isAr ? 'شارت' : 'Chart'}
                        </button>
                        {!readOnly && onOpenPaperTrade && (
                          <button
                            type="button"
                            onClick={() => onOpenPaperTrade(coin)}
                            className="px-2.5 py-1 rounded bg-emerald-500/20 text-emerald-300 hover:bg-emerald-500/30 font-bold"
                          >
                            {isAr ? 'تداول' : 'Trade'}
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
};
