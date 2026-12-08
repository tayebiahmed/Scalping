import React, { useMemo, useRef, useState } from 'react';
import {
  Activity, ArrowUpRight, Globe, Layers3, LogOut, Radar,
  Search, ShieldCheck, Sparkles, TrendingUp, Waves,
} from 'lucide-react';
import type { BtcRegimeSnapshot, Language, UnifiedScanResult } from '../../engine/types.ts';
import { ProSectionHub } from './ProSectionHub.tsx';
import { buildProConclusion, rankProResults } from '../proInsights.ts';

interface ScalpingDZProPageProps {
  results: UnifiedScanResult[];
  btcRegime: BtcRegimeSnapshot | null;
  lang: Language;
  onNavigate: (path: string) => void;
  onLogout: () => void;
}

type SignalFilter = 'all' | 'ignition_entry' | 'pre_ignition' | 'late_chasing';
type SortMode = 'score' | 'volume' | 'confluence';

const number = (value: number | undefined, digits = 2) =>
  typeof value === 'number' && Number.isFinite(value)
    ? value.toLocaleString('en-US', { maximumFractionDigits: digits })
    : '—';

function Sparkline({ values }: { values: number[] }) {
  const valid = values.filter(Number.isFinite);
  if (valid.length < 2) return <span className="text-[10px] text-slate-600">—</span>;
  const min = Math.min(...valid);
  const max = Math.max(...valid);
  const range = max - min || 1;
  const points = valid.map((value, index) =>
    `${(index / (valid.length - 1)) * 100},${27 - ((value - min) / range) * 23}`
  ).join(' ');
  return <svg viewBox="0 0 100 30" preserveAspectRatio="none" className="h-9 w-24" role="img" aria-label="Recent price movement"><polyline points={points} fill="none" stroke="#55D6BE" strokeWidth="2" vectorEffect="non-scaling-stroke" /></svg>;
}

function Metric({ label, value, note, icon: Icon, tone = 'cyan' }: {
  label: string; value: string | number; note: string; icon: React.ComponentType<{ className?: string }>; tone?: 'cyan' | 'green' | 'blue' | 'gold';
}) {
  const tones = {
    cyan: 'border-cyan-400/20 bg-cyan-400/[0.07] text-cyan-200',
    green: 'border-emerald-400/20 bg-emerald-400/[0.07] text-emerald-200',
    blue: 'border-sky-400/20 bg-sky-400/[0.07] text-sky-200',
    gold: 'border-amber-400/20 bg-amber-400/[0.07] text-amber-200',
  };
  return <article className="pro-metric-card rounded-2xl border border-[#20314A] bg-[#0B1422] p-4">
    <div className="flex items-center justify-between gap-3"><span className="text-[11px] font-semibold text-slate-400">{label}</span><span className={'rounded-xl border p-2 ' + tones[tone]}><Icon className="h-4 w-4" /></span></div>
    <div className="mt-3 truncate text-2xl font-black tracking-tight text-white">{value}</div>
    <p className="mt-1 text-[10px] text-slate-500">{note}</p>
  </article>;
}

function SignalCard({ coin, lang, onInspect }: {
  coin: UnifiedScanResult; lang: Language; onInspect: (symbol: string) => void;
}) {
  const ar = lang === 'ar';
  const insight = buildProConclusion(coin, lang);
  const votes = coin.ignition.strategyVotes ?? [];
  const aligned = insight.aligned;
  const opposed = insight.conflicting;
  const reason = insight.reason;
  const stageLabel = insight.stage;
  const change = Number.isFinite(coin.priceChangePercent) ? coin.priceChangePercent : null;
  const cardGuidance = coin.ignition?.stage === 'pre_ignition'
    ? (ar ? 'النشاط في مرحلة مبكرة؛ راقب ثبات الحجم وتأكيد الشمعة المغلقة.' : 'Early activity: monitor volume stability and wait for a closed-candle confirmation.')
    : coin.ignition?.stage === 'ignition_entry'
      ? (ar ? 'توافق المحركات أعلى في هذه اللقطة؛ راجع السياق والمخاطر ولا تعتبر الدرجة ضماناً.' : 'Engines are more aligned in this snapshot; review context and risk—this score is not a guarantee.')
      : coin.ignition?.stage === 'late_chasing'
        ? (ar ? 'الحركة في مرحلة متقدمة؛ تجنب مطاردة السعر وراقب التهدئة أو تراجع الزخم.' : 'The move is advanced; avoid chasing and monitor for consolidation or fading momentum.')
        : (ar ? 'المعطيات الحالية غير كافية لتصنيف أوضح؛ انتظر تحديثاً موثوقاً.' : 'Current evidence is insufficient for a clearer classification; wait for a reliable update.');
  return <article className="pro-signal-card group rounded-2xl border border-[#20314A] bg-[#0B1422] p-4 transition duration-200 hover:-translate-y-0.5 hover:border-cyan-300/30">
    <div className="flex flex-wrap items-start justify-between gap-3">
      <div className="flex min-w-0 items-center gap-3">
        <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl border border-cyan-300/20 bg-cyan-300/[0.08] text-cyan-200"><Activity className="h-5 w-5" /></div>
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2"><h3 className="font-mono text-base font-black text-white">{coin.symbol}</h3><span className="rounded-md border border-slate-700 bg-slate-900/70 px-2 py-1 text-[9px] text-slate-300">{coin.scalpingExplosion?.timeframe || '—'}</span></div>
          <p className="mt-1 line-clamp-2 text-[11px] leading-5 text-slate-400">{reason}</p>
        </div>
      </div>
      <div className="flex items-center gap-3">
        <Sparkline values={coin.sparkline || []} />
        <div className="text-end"><div className="font-mono text-lg font-black text-white">${number(coin.price, (coin.price ?? 0) < 1 ? 8 : 4)}</div><div className="text-[9px] text-slate-500">{ar ? 'السعر المرصود' : 'Observed price'}</div></div>
      </div>
    </div>
    <div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-4">
      <div className="rounded-xl border border-[#1D3049] bg-[#08111E] p-3"><div className="text-[9px] text-slate-500">{ar ? 'درجة المحرك' : 'Engine score'}</div><div className="mt-1 text-xl font-black text-white">{number(coin.totalScore, 0)}<span className="ms-1 text-[10px] font-medium text-slate-500">/100</span></div></div>
      <div className="rounded-xl border border-[#1D3049] bg-[#08111E] p-3"><div className="text-[9px] text-slate-500">{ar ? 'توافق الاستراتيجيات' : 'Aligned strategies'}</div><div className="mt-1 text-xl font-black text-cyan-200">{aligned}<span className="ms-1 text-[10px] font-medium text-slate-500">/ {votes.length}</span></div></div>
      <div className="rounded-xl border border-[#1D3049] bg-[#08111E] p-3"><div className="text-[9px] text-slate-500">{ar ? 'حجم التداول' : 'Quote volume'}</div><div className="mt-1 truncate text-sm font-bold text-white">${number(coin.quoteVolume, 0)}</div></div>
      <div className="rounded-xl border border-[#1D3049] bg-[#08111E] p-3"><div className="text-[9px] text-slate-500">{ar ? 'تغير 24 ساعة' : '24h change'}</div><div className={'mt-1 text-sm font-bold ' + (change === null ? 'text-slate-400' : change >= 0 ? 'text-emerald-300' : 'text-rose-300')}>{change === null ? '—' : (change > 0 ? '+' : '') + number(change) + '%'}</div></div>
    </div>
    <div className="mt-3 flex flex-wrap items-center justify-between gap-3 border-t border-[#1D3049] pt-3">
      <div className="flex flex-wrap items-center gap-2 text-[10px]">
        <span className="rounded-full border border-cyan-400/20 bg-cyan-400/[0.07] px-2.5 py-1 text-cyan-200">{stageLabel}</span>
        <span className="text-slate-500">{ar ? 'المؤيد' : 'Aligned'}: <b className="text-emerald-300">{aligned}</b></span>
        <span className="text-slate-500">{ar ? 'المعارض' : 'Conflicting'}: <b className="text-amber-300">{opposed}</b></span>
      </div>
      <button type="button" onClick={() => onInspect(coin.symbol)} className="inline-flex items-center gap-2 rounded-lg border border-cyan-300/25 bg-cyan-300/[0.08] px-3 py-2 text-[10px] font-bold text-cyan-100 hover:bg-cyan-300/[0.14]">
        {ar ? 'تفاصيل الرصد' : 'View analysis'} <ArrowUpRight className="h-3.5 w-3.5" />
      </button>
    </div>
    <div className="mt-3 flex items-start gap-3 rounded-xl border border-emerald-300/15 bg-[linear-gradient(110deg,rgba(16,185,129,.09),rgba(56,189,248,.035))] px-3 py-3">
      <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-emerald-300/20 bg-emerald-300/[0.08] text-emerald-200"><ShieldCheck className="h-4 w-4" /></span>
      <div className="min-w-0"><div className="text-[9px] font-black tracking-wide text-emerald-200">{ar ? 'قراءة المحلل' : 'ANALYST NOTE'}</div><p className="mt-1 text-[10px] leading-5 text-slate-300">{cardGuidance}</p></div>
    </div>
    <p className="mt-2 text-[9px] leading-4 text-slate-600">{ar ? 'بيانات رصد وتحليل فقط؛ الدرجة وتوافق الاستراتيجيات لا يضمنان نتيجة مستقبلية.' : 'Monitoring and research data only; scores and strategy confluence do not guarantee future outcomes.'}</p>
  </article>;
}

export const ScalpingDZProPage: React.FC<ScalpingDZProPageProps> = ({
  results, btcRegime, lang: initialLang, onNavigate, onLogout,
}) => {
  const [lang, setLang] = useState<Language>(initialLang);
  const ar = lang === 'ar';
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<SignalFilter>('all');
  const [sort, setSort] = useState<SortMode>('score');
  const [scrollTop, setScrollTop] = useState(0);
  const listRef = useRef<HTMLDivElement>(null);
  const rowHeight = 260;
  const visibleCount = 8;

  const filtered = useMemo(() => {
    const q = query.trim().toUpperCase();
    const matched = results.filter((coin) => {
      if (q && !coin.symbol.toUpperCase().includes(q)) return false;
      if (filter !== 'all' && coin.ignition?.stage !== filter) return false;
      return true;
    });
    if (sort === 'volume') return matched.sort((a, b) => b.quoteVolume - a.quoteVolume);
    if (sort === 'confluence') return matched.sort((a, b) => (b.ignition?.alignedStrategiesCount ?? 0) - (a.ignition?.alignedStrategiesCount ?? 0));
    return rankProResults(matched);
  }, [results, query, filter, sort]);

  const start = Math.max(0, Math.floor(scrollTop / rowHeight) - 1);
  const end = Math.min(filtered.length, start + visibleCount + 2);
  const shown = filtered.slice(start, end);
  const btcText = btcRegime ? (ar ? btcRegime.labelAr : btcRegime.labelEn) : (ar ? 'غير متاح' : 'Unavailable');
  const ignitionCount = results.filter((r) => r.ignition?.stage === 'ignition_entry').length;
  const earlyCount = results.filter((r) => r.ignition?.stage === 'pre_ignition').length;
  const lateCount = results.filter((r) => r.ignition?.stage === 'late_chasing').length;
  const resetList = () => { setScrollTop(0); if (listRef.current) listRef.current.scrollTop = 0; };

  return <div dir={ar ? 'rtl' : 'ltr'} className="scalping-pro-page min-h-screen text-slate-100">
    <header className="scalping-pro-header sticky top-0 z-30 border-b bg-[#080E1A]/90 px-3 py-3 backdrop-blur-xl sm:px-6">
      <div className="mx-auto flex max-w-[1720px] flex-wrap items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-3">
          <div className="flex h-11 w-11 items-center justify-center rounded-2xl border border-emerald-300/25 bg-emerald-300/[0.09] text-emerald-200"><Layers3 className="h-5 w-5" /></div>
          <div><div className="flex flex-wrap items-center gap-2"><h1 className="text-base font-black tracking-tight text-white">ScalpingDZ <span className="text-emerald-300">PRO</span></h1><span className="rounded-full border border-emerald-400/20 bg-emerald-400/[0.07] px-2 py-0.5 text-[9px] font-bold text-emerald-200">{ar ? 'مساحة تحليل مستقلة' : 'INDEPENDENT RESEARCH'}</span></div><p className="mt-0.5 text-[10px] text-slate-500">{ar ? 'منصة الرصد والتحليل الكمي' : 'Market monitoring & quantitative research workspace'}</p></div>
        </div>
        <div className="flex items-center gap-2">
          <button onClick={() => onNavigate('/scanner')} className="rounded-lg border border-slate-700 bg-slate-900/80 px-3 py-2 text-[10px] font-semibold text-slate-200">{ar ? 'الواجهة الرئيسية' : 'Classic workspace'}</button>
          <button onClick={() => setLang(ar ? 'en' : 'ar')} aria-label="Switch language" className="rounded-lg border border-slate-700 bg-slate-900/80 px-3 py-2 text-[10px] text-slate-200"><Globe className="inline h-3.5 w-3.5" /> {ar ? 'EN' : 'AR'}</button>
          <button onClick={onLogout} aria-label={ar ? 'تسجيل الخروج' : 'Sign out'} className="rounded-lg border border-slate-700 bg-slate-900/80 p-2 text-slate-300"><LogOut className="h-4 w-4" /></button>
        </div>
      </div>
    </header>

    <main className="mx-auto max-w-[1720px] space-y-6 px-3 py-5 sm:px-6 sm:py-7">
      <section className="pro-hero relative overflow-hidden rounded-[28px] border border-emerald-300/15 bg-[linear-gradient(120deg,#10263A_0%,#0C192B_52%,#101C2C_100%)] p-5 sm:p-7">
        <div className="pointer-events-none absolute -end-16 -top-24 h-72 w-72 rounded-full bg-emerald-400/[0.07] blur-3xl" />
        <div className="relative grid gap-6 xl:grid-cols-[minmax(0,1.35fr)_minmax(260px,.65fr)] xl:items-end">
          <div><div className="flex items-center gap-2 text-[10px] font-black tracking-[.18em] text-emerald-200"><Radar className="h-4 w-4" /> {ar ? 'مركز القيادة والتحليل' : 'COMMAND & RESEARCH CENTER'}</div>
            <h2 className="mt-3 max-w-3xl text-2xl font-black leading-tight text-white sm:text-3xl">{ar ? 'رؤية واحدة للسوق، وكل أداة في مكانها.' : 'One market view. Every research tool in its place.'}</h2>
            <p className="mt-3 max-w-3xl text-xs leading-6 text-slate-300/75">{ar ? 'واجهة موحدة لقراءة نتائج المحركات الحالية، مراجعة توافق الاستراتيجيات، ومتابعة جودة البيانات. لا تنشئ هذه الصفحة دورة فحص ثانية.' : 'A unified workspace for the current engine snapshot, strategy confluence and data quality. This page does not create a second scanning loop.'}</p>
          </div>
          <div className="rounded-2xl border border-white/[0.08] bg-[#07111E]/55 p-4 backdrop-blur">
            <div className="flex items-center justify-between gap-3"><span className="text-[10px] font-semibold text-slate-400">{ar ? 'سياق السوق العام' : 'Market context'}</span><span className="flex items-center gap-1.5 text-[9px] text-emerald-200"><span className="h-1.5 w-1.5 rounded-full bg-emerald-300" />{ar ? 'لقطة المحركات الحالية' : 'Current engine snapshot'}</span></div>
            <div className="mt-2 flex items-center gap-3"><div className="rounded-xl border border-sky-300/20 bg-sky-300/[0.08] p-2 text-sky-200"><Waves className="h-5 w-5" /></div><div><div className="text-sm font-black text-white">{ar ? 'نظام بيتكوين' : 'Bitcoin regime'}</div><div className="mt-0.5 text-xs text-slate-300">{btcText}</div></div></div>
            <div className="mt-3 border-t border-white/[0.07] pt-3 text-[10px] leading-5 text-slate-500">{ar ? 'يُعرض السياق كما وصل من المحرك؛ لا يتم استنتاج اتجاه جديد هنا.' : 'Context is displayed as supplied by the engine; no new direction is inferred here.'}</div>
          </div>
        </div>
      </section>

      <ProSectionHub lang={lang} onNavigate={onNavigate} />

      <section className="grid grid-cols-2 gap-3 xl:grid-cols-4">
        <Metric label={ar ? 'الرموز في اللقطة' : 'Symbols in snapshot'} value={results.length} note={ar ? 'من نتائج الماسح الحالية' : 'From the current scanner snapshot'} icon={Radar} tone="cyan" />
        <Metric label={ar ? 'مرحلة نشاط مبكر' : 'Early activity'} value={earlyCount} note={ar ? 'تصنيف المحرك الحالي' : 'Current engine classification'} icon={Sparkles} tone="blue" />
        <Metric label={ar ? 'مرحلة نشاط متقدم' : 'Advanced activity'} value={ignitionCount} note={ar ? 'تصنيف المحرك الحالي' : 'Current engine classification'} icon={TrendingUp} tone="green" />
        <Metric label={ar ? 'مرحلة متأخرة' : 'Late phase'} value={lateCount} note={ar ? 'تُعرض للمراجعة لا للتوصية' : 'Shown for review, not recommendation'} icon={ShieldCheck} tone="gold" />
      </section>

      <section className="overflow-hidden rounded-3xl border border-[#20314A] bg-[#0A1321]/95">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#20314A] px-4 py-4 sm:px-5">
          <div><div className="flex items-center gap-2"><span className="rounded-lg border border-cyan-300/20 bg-cyan-300/[0.08] p-2 text-cyan-200"><Activity className="h-4 w-4" /></span><div><h2 className="text-sm font-black text-white">{ar ? 'لوحة الرصد الحالية' : 'Live research board'}</h2><p className="mt-1 text-[10px] text-slate-500">{ar ? 'مقارنة وتصنيف نتائج المحركات دون إصدار أوامر' : 'Compare and classify engine results without submitting orders'}</p></div></div></div>
          <span className="rounded-full border border-slate-700 bg-slate-900/70 px-3 py-1.5 text-[9px] text-slate-400">{ar ? 'قراءة فقط · بيانات المحركات' : 'READ ONLY · ENGINE DATA'}</span>
        </div>
        <div className="grid gap-2 border-b border-[#20314A] p-4 md:grid-cols-[minmax(0,1fr)_190px_190px]">
          <label className="relative"><Search className="absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" /><input value={query} onChange={(e) => { setQuery(e.target.value); resetList(); }} placeholder={ar ? 'ابحث عن رمز العملة...' : 'Search a symbol...'} className="w-full rounded-xl border border-slate-700 bg-[#07101D] py-3 ps-10 pe-3 text-xs text-white outline-none transition focus:border-emerald-300/50" /></label>
          <select value={filter} onChange={(e) => { setFilter(e.target.value as SignalFilter); resetList(); }} className="rounded-xl border border-slate-700 bg-[#07101D] px-3 py-3 text-xs text-slate-200 outline-none focus:border-emerald-300/50">
            <option value="all">{ar ? 'جميع المراحل' : 'All phases'}</option><option value="ignition_entry">{ar ? 'نشاط متقدم' : 'Ignition phase'}</option><option value="pre_ignition">{ar ? 'نشاط مبكر' : 'Early phase'}</option><option value="late_chasing">{ar ? 'مرحلة متأخرة' : 'Late phase'}</option>
          </select>
          <select value={sort} onChange={(e) => setSort(e.target.value as SortMode)} className="rounded-xl border border-slate-700 bg-[#07101D] px-3 py-3 text-xs text-slate-200 outline-none focus:border-emerald-300/50">
            <option value="score">{ar ? 'ترتيب درجة المحرك' : 'Sort by engine score'}</option><option value="volume">{ar ? 'ترتيب حجم التداول' : 'Sort by quote volume'}</option><option value="confluence">{ar ? 'ترتيب التوافق' : 'Sort by confluence'}</option>
          </select>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 text-[10px] text-slate-500 sm:px-5"><span>{ar ? `النتائج المطابقة: ${filtered.length}` : `Matching results: ${filtered.length}`}</span><span>{ar ? 'الأرقام وصفية وتعتمد على آخر لقطة متاحة.' : 'Metrics are descriptive and depend on the latest available snapshot.'}</span></div>
        <div ref={listRef} onScroll={(e) => setScrollTop(e.currentTarget.scrollTop)} className="max-h-[min(72vh,900px)] min-h-[320px] overflow-auto px-4 pb-4 sm:px-5" role="region" aria-label={ar ? 'نتائج الرصد' : 'Research results'}>
          {filtered.length === 0 ? <div className="rounded-2xl border border-dashed border-slate-700 p-12 text-center text-xs text-slate-500">{ar ? 'لا توجد نتائج مطابقة أو لم تصل لقطة الماسح بعد.' : 'No matching results, or the scanner snapshot has not arrived yet.'}</div> : <div style={{ height: filtered.length * rowHeight, position: 'relative' }}><div style={{ position: 'absolute', top: start * rowHeight, left: 0, right: 0 }} className="space-y-3">{shown.map((coin) => <div key={coin.symbol} style={{ minHeight: rowHeight - 12 }}><SignalCard coin={coin} lang={lang} onInspect={() => onNavigate('/scanner')} /></div>)}</div></div>}
        </div>
      </section>
      <footer className="flex flex-wrap items-center justify-between gap-2 px-1 pb-4 text-[9px] text-slate-600"><span>SCALPINGDZ PRO · {ar ? 'مساحة الرصد والتحليل' : 'RESEARCH WORKSPACE'}</span><span>{ar ? 'لا يتم إنشاء أوامر أو تغيير إعدادات المحركات من هذه الصفحة.' : 'No orders are created and no engine settings are changed from this page.'}</span></footer>
    </main>
  </div>;
};
