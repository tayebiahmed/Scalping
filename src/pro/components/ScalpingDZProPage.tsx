import React, { useMemo, useRef, useState } from 'react';
import {
  Activity, BarChart3, Bell, BookOpen, ChevronDown,
  ExternalLink, Globe, Layers3, LogOut, Radar, Search, ShieldCheck, Sparkles,
  Target,
} from 'lucide-react';
import type { BtcRegimeSnapshot, Language, UnifiedScanResult } from '../../engine/types.ts';

interface ScalpingDZProPageProps {
  results: UnifiedScanResult[];
  btcRegime: BtcRegimeSnapshot | null;
  lang: Language;
  onNavigate: (path: string) => void;
  onLogout: () => void;
}

type SignalFilter = 'all' | 'ignition_entry' | 'pre_ignition' | 'late_chasing';

const money = (value: number | undefined) =>
  typeof value === 'number' && Number.isFinite(value) && value > 0
    ? value.toLocaleString('en-US', { maximumFractionDigits: value < 1 ? 8 : 4 })
    : null;

function Sparkline({ values }: { values: number[] }) {
  const valid = values.filter((value) => Number.isFinite(value));
  if (valid.length < 2) {
    return <span className="text-[10px] text-slate-600">—</span>;
  }
  const min = Math.min(...valid);
  const max = Math.max(...valid);
  const range = max - min || 1;
  const points = valid.map((value, index) =>
    `${(index / (valid.length - 1)) * 100},${28 - ((value - min) / range) * 25}`
  ).join(' ');
  return (
    <svg viewBox="0 0 100 30" preserveAspectRatio="none" className="h-8 w-28" role="img" aria-label="Price sparkline">
      <polyline points={points} fill="none" stroke="#38D6C5" strokeWidth="1.8" vectorEffect="non-scaling-stroke" />
    </svg>
  );
}

function SignalCard({ coin, btcRegime, lang, onInspect }: {
  coin: UnifiedScanResult;
  btcRegime: BtcRegimeSnapshot | null;
  lang: Language;
  onInspect: (symbol: string) => void;
}) {
  const ar = lang === 'ar';
  const levels = coin.referenceLevels;
  const reason = (ar ? coin.appearanceReasonsAr : coin.appearanceReasonsEn)?.[0]
    || (ar ? coin.ignition?.reasonsAr : coin.ignition?.reasonsEn)?.[0]
    || (ar ? 'لا يوجد سبب موثق في بيانات الإشارة' : 'No reason supplied in signal data');
  const availableFields = [
    coin.price, levels?.entryPrice, levels?.stopLoss, levels?.tp1, levels?.tp2, levels?.tp3,
    coin.ignition?.score, coin.ignition?.ladderProgressPct,
  ].filter((value) => typeof value === 'number' && Number.isFinite(value)).length;
  const phase = ar ? coin.ignition?.ladderLabelAr : coin.ignition?.ladderLabelEn;
  const btcLabel = btcRegime ? (ar ? btcRegime.labelAr : btcRegime.labelEn) : (ar ? 'غير متاح' : 'Unavailable');
  const showPrice = money(coin.price);
  const entry = money(levels?.entryPrice);
  const stop = money(levels?.stopLoss);
  const tp1 = money(levels?.tp1);
  const tp2 = money(levels?.tp2);
  const tp3 = money(levels?.tp3);
  return (
    <article className="rounded-2xl border border-[#1B2B45] bg-[#0B1424] p-4 shadow-[0_10px_30px_rgba(0,0,0,.16)]">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex min-w-0 items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-cyan-400/20 bg-cyan-400/10 text-cyan-200"><Activity className="h-5 w-5" /></div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="font-mono text-base font-black text-white">{coin.symbol}</h3>
              <span className="rounded-md border border-slate-700 px-2 py-0.5 text-[10px] text-slate-300">{coin.scalpingExplosion?.timeframe || '—'}</span>
              <span className="rounded-md bg-slate-800 px-2 py-0.5 text-[10px] text-slate-300">{ar ? 'الاتجاه غير محدد صراحةً' : 'Direction not explicitly provided'}</span>
            </div>
            <p className="mt-1 line-clamp-2 text-xs leading-5 text-slate-400">{reason}</p>
          </div>
        </div>
        <div className="flex items-center gap-3">
          <Sparkline values={coin.sparkline || []} />
          <div className="text-end">
            <div className="font-mono text-lg font-black text-white">{showPrice ? '$' + showPrice : '—'}</div>
            <div className="text-[10px] text-slate-500">{ar ? 'السعر الحالي' : 'Current price'}</div>
          </div>
        </div>
      </div>

      <div className="mt-4 rounded-xl border border-[#1D304D] bg-[#07101D] p-3">
        <div className="mb-2 flex items-center justify-between gap-2 text-[11px]">
          <span className="font-semibold text-cyan-200">{phase || (ar ? 'حالة السلم غير متاحة' : 'Ladder state unavailable')}</span>
          <span className="font-mono text-slate-400">{Number.isFinite(coin.ignition?.ladderProgressPct) ? Math.max(0, Math.min(100, coin.ignition.ladderProgressPct)) + '%' : '—'}</span>
        </div>
        <div className="h-2 overflow-hidden rounded-full bg-slate-800">
          <div className="h-full rounded-full bg-gradient-to-r from-cyan-500 to-emerald-400" style={{ width: Number.isFinite(coin.ignition?.ladderProgressPct) ? Math.max(0, Math.min(100, coin.ignition.ladderProgressPct)) + '%' : '0%' }} />
        </div>
      </div>

      <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
        {[
          [ar ? 'الدخول' : 'Entry', entry],
          [ar ? 'الوقف' : 'Stop', stop],
          ['TP1', tp1],
          ['TP2 / TP3', tp2 && tp3 ? tp2 + ' / ' + tp3 : tp2 || tp3],
        ].map(([label, value]) => (
          <div key={String(label)} className="rounded-lg border border-[#1B2B45] bg-[#08111F] px-3 py-2">
            <div className="text-[10px] text-slate-500">{label}</div>
            <div className="mt-1 truncate font-mono text-xs font-bold text-slate-200">{value ? '$' + value : (ar ? 'غير متاح' : 'Unavailable')}</div>
          </div>
        ))}
      </div>

      <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-[#1B2B45] pt-3 text-[10px]">
        <div className="flex flex-wrap gap-3 text-slate-400">
          <span>{ar ? 'توافق الاستراتيجيات' : 'Strategy confluence'}: <b className="text-white">{coin.ignition?.alignedStrategiesCount ?? '—'}/{coin.ignition?.totalStrategies ?? '—'}</b></span>
          <span title={ar ? 'قد تتداخل الاستراتيجيات لأنها قد تستخدم مؤشرات مشتركة' : 'Strategies may overlap because they can share indicators'}>{ar ? 'قد يوجد تداخل بين الأصوات' : 'Votes may overlap'}</span>
          <span>{ar ? 'جودة الحقول' : 'Field coverage'}: <b className="text-cyan-200">{availableFields}/8</b> <span className="text-slate-600">{ar ? 'محسوب بواسطة Pro' : 'Calculated by Pro'}</span></span>
          <span>{ar ? 'حالة BTC' : 'BTC context'}: {btcLabel}</span>
        </div>
        <button type="button" onClick={() => onInspect(coin.symbol)} className="inline-flex items-center gap-1 rounded-lg border border-cyan-400/30 bg-cyan-400/10 px-3 py-2 font-semibold text-cyan-200 hover:bg-cyan-400/20">
          {ar ? 'فتح الواجهة الكلاسيكية' : 'Open classic UI'} <ExternalLink className="h-3 w-3" />
        </button>
      </div>
      <div className="mt-2 text-[9px] text-slate-600">{ar ? 'الدرجة والحالة والأسباب من مخرجات محركات المنصة الحالية؛ اكتمال الحقول فقط محسوب داخل Pro.' : 'Scores, states and reasons come from existing engine outputs; only field coverage is calculated by Pro.'}</div>
    </article>
  );
}

export const ScalpingDZProPage: React.FC<ScalpingDZProPageProps> = ({
  results, btcRegime, lang: initialLang, onNavigate, onLogout,
}) => {
  const [lang, setLang] = useState<Language>(initialLang);
  const ar = lang === 'ar';
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<SignalFilter>('all');
  const [sort, setSort] = useState<'score' | 'volume' | 'confluence'>('score');
  const [scrollTop, setScrollTop] = useState(0);
  const listRef = useRef<HTMLDivElement>(null);
  const rowHeight = 244;
  const visibleCount = 10;

  const filtered = useMemo(() => {
    const q = query.trim().toUpperCase();
    return results.filter((coin) => {
      if (q && !coin.symbol.toUpperCase().includes(q)) return false;
      if (filter !== 'all' && coin.ignition?.stage !== filter) return false;
      return true;
    }).sort((a, b) => sort === 'volume'
      ? b.quoteVolume - a.quoteVolume
      : sort === 'confluence'
        ? (b.ignition?.alignedStrategiesCount ?? 0) - (a.ignition?.alignedStrategiesCount ?? 0)
        : b.totalScore - a.totalScore);
  }, [results, query, filter, sort]);

  const start = Math.max(0, Math.floor(scrollTop / rowHeight) - 2);
  const end = Math.min(filtered.length, start + visibleCount + 4);
  const shown = filtered.slice(start, end);
  const btcText = btcRegime ? (ar ? btcRegime.labelAr : btcRegime.labelEn) : (ar ? 'بيانات نظام BTC غير متاحة' : 'BTC regime unavailable');

  return (
    <div dir={ar ? 'rtl' : 'ltr'} className="min-h-screen bg-[#060A13] text-slate-100">
      <header className="sticky top-0 z-30 flex min-h-16 flex-wrap items-center justify-between gap-3 border-b border-[#1B2942] bg-[#080E1A]/95 px-3 py-3 backdrop-blur sm:px-5 lg:px-8">
        <div className="flex min-w-0 items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-cyan-400/30 bg-cyan-400/10 text-cyan-200"><Layers3 className="h-5 w-5" /></div>
          <div><div className="flex items-center gap-2"><h1 className="text-sm font-black sm:text-base">ScalpingDZ <span className="text-cyan-300">Pro</span></h1><span className="rounded-md border border-emerald-500/30 bg-emerald-500/10 px-2 py-0.5 text-[9px] text-emerald-300">{ar ? 'قراءة فقط' : 'READ ONLY'}</span></div><p className="text-[10px] text-slate-500">{ar ? 'مركز قيادة مستقل — يقرأ لقطة الماسح الحالية دون تشغيل ماسح إضافي' : 'Independent command center — reads the existing scanner snapshot only'}</p></div>
        </div>
        <div className="flex items-center gap-2">
          <button onClick={() => onNavigate('/pro/operations')} className="rounded-lg border border-cyan-400/30 bg-cyan-400/10 px-3 py-2 text-[11px] font-semibold text-cyan-200">{ar ? 'مركز العمليات' : 'Operations Center'}</button>
          <button onClick={() => onNavigate('/pro/strategies')} className="rounded-lg border border-cyan-400/30 bg-cyan-400/10 px-3 py-2 text-[11px] font-semibold text-cyan-200">{ar ? 'مكتبة الاستراتيجيات' : 'Strategy Library'}</button>
          <button onClick={() => onNavigate('/pro/research')} className="rounded-lg border border-cyan-400/30 bg-cyan-400/10 px-3 py-2 text-[11px] font-semibold text-cyan-200">{ar ? 'مختبر الإشارات' : 'Signal Research'}</button>
          <button onClick={() => onNavigate('/pro/intelligence')} className="rounded-lg border border-cyan-400/30 bg-cyan-400/10 px-3 py-2 text-[11px] font-semibold text-cyan-200">{ar ? 'التحليل الفني' : 'Trade Intelligence'}</button>
          <button onClick={() => onNavigate('/pro/performance')} className="rounded-lg border border-cyan-400/30 bg-cyan-400/10 px-3 py-2 text-[11px] font-semibold text-cyan-200">{ar ? 'الأداء والتدريب' : 'Performance & Training'}</button>
          <button onClick={() => onNavigate('/pro/system')} className="rounded-lg border border-cyan-400/30 bg-cyan-400/10 px-3 py-2 text-[11px] font-semibold text-cyan-200">{ar ? 'التنبيهات والنظام' : 'Alerts & System'}</button>
          <button onClick={() => onNavigate('/pro/opportunities')} className="rounded-lg border border-cyan-400/30 bg-cyan-400/10 px-3 py-2 text-[11px] font-semibold text-cyan-200">{ar ? 'ذكاء الفرص' : 'Opportunity Intel'}</button>
          <button onClick={() => onNavigate('/pro/engines')} className="rounded-lg border border-cyan-400/30 bg-cyan-400/10 px-3 py-2 text-[11px] font-semibold text-cyan-200">{ar ? 'محركات السوق' : 'Market Engines'}</button>
          <button onClick={() => onNavigate('/pro/strategy-intelligence')} className="rounded-lg border border-cyan-400/30 bg-cyan-400/10 px-3 py-2 text-[11px] font-semibold text-cyan-200">{ar ? 'ذكاء الاستراتيجيات' : 'Strategy Intelligence'}</button>
          <button onClick={() => onNavigate('/pro/performance')} className="rounded-lg border border-cyan-400/30 bg-cyan-400/10 px-3 py-2 text-[11px] font-semibold text-cyan-200">{ar ? 'الأداء والتدريب' : 'Performance & Training'}</button>
          <button onClick={() => onNavigate('/scanner')} className="rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-[11px] font-semibold text-slate-200">{ar ? 'فتح الواجهة الكلاسيكية' : 'Open classic UI'}</button>
          <button onClick={() => setLang(ar ? 'en' : 'ar')} className="rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-[11px] text-slate-200"><Globe className="inline h-3.5 w-3.5" /> {ar ? 'EN' : 'AR'}</button>
          <button onClick={onLogout} aria-label={ar ? 'تسجيل الخروج' : 'Sign out'} className="rounded-lg border border-slate-700 bg-slate-900 p-2 text-slate-300"><LogOut className="h-4 w-4" /></button>
        </div>
      </header>

      <main className="mx-auto max-w-[1720px] space-y-5 p-3 sm:p-5 lg:p-7">
        <section className="grid grid-cols-2 gap-3 xl:grid-cols-4">
          {[
            { label: ar ? 'النتائج الحالية' : 'Current results', value: results.length, icon: Radar },
            { label: ar ? 'بداية اشتعال' : 'Ignition entry', value: results.filter((r) => r.ignition?.stage === 'ignition_entry').length, icon: Activity },
            { label: ar ? 'ما قبل الاشتعال' : 'Pre-ignition', value: results.filter((r) => r.ignition?.stage === 'pre_ignition').length, icon: Sparkles },
            { label: ar ? 'نظام BTC' : 'BTC regime', value: btcText, icon: ShieldCheck },
          ].map((item) => { const Icon = item.icon; return <div key={item.label} className="rounded-xl border border-[#1B2942] bg-[#0B1220] p-4"><div className="flex items-center gap-2 text-[10px] text-slate-400"><Icon className="h-4 w-4 text-cyan-300" />{item.label}</div><div className="mt-2 truncate text-lg font-black text-white">{item.value}</div></div>; })}
        </section>

        <section className="rounded-2xl border border-[#1B2942] bg-[#0B1220] p-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div><h2 className="text-base font-black">{ar ? 'مركز القيادة — الفرص الحالية' : 'Command Center — Current opportunities'}</h2><p className="mt-1 text-[10px] text-slate-500">{ar ? 'بيانات من نفس نتائج الماسح؛ لا يتم إرسال طلب فحص جديد من Pro.' : 'Uses the same scanner results; Pro does not request another scan.'}</p></div>
            <span className="rounded-md border border-cyan-400/20 bg-cyan-400/5 px-2 py-1 text-[10px] text-cyan-200">{ar ? 'مصدر البيانات: محركات المنصة' : 'Data source: existing platform engines'}</span>
          </div>
          <div className="mt-4 grid grid-cols-1 gap-2 md:grid-cols-[1fr_180px_180px]">
            <label className="relative"><Search className="absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" /><input value={query} onChange={(e) => { setQuery(e.target.value); setScrollTop(0); if (listRef.current) listRef.current.scrollTop = 0; }} placeholder={ar ? 'ابحث عن العملة...' : 'Search symbol...'} className="w-full rounded-lg border border-slate-700 bg-[#07101D] py-2 ps-9 pe-3 text-xs text-white outline-none focus:border-cyan-400/50" /></label>
            <select value={filter} onChange={(e) => { setFilter(e.target.value as SignalFilter); setScrollTop(0); if (listRef.current) listRef.current.scrollTop = 0; }} className="rounded-lg border border-slate-700 bg-[#07101D] px-3 py-2 text-xs text-slate-200">
              <option value="all">{ar ? 'كل الحالات' : 'All states'}</option><option value="ignition_entry">{ar ? 'بداية اشتعال' : 'Ignition entry'}</option><option value="pre_ignition">{ar ? 'ما قبل الاشتعال' : 'Pre-ignition'}</option><option value="late_chasing">{ar ? 'مطاردة متأخرة' : 'Late chasing'}</option>
            </select>
            <select value={sort} onChange={(e) => setSort(e.target.value as typeof sort)} className="rounded-lg border border-slate-700 bg-[#07101D] px-3 py-2 text-xs text-slate-200">
              <option value="score">{ar ? 'درجة المحرك' : 'Engine score'}</option><option value="volume">{ar ? 'حجم التداول' : 'Quote volume'}</option><option value="confluence">{ar ? 'توافق الاستراتيجيات' : 'Strategy confluence'}</option>
            </select>
          </div>
          <div className="mt-3 flex items-center justify-between text-[10px] text-slate-500"><span>{ar ? `عرض ${filtered.length} نتيجة` : `${filtered.length} results`}</span><span>{ar ? 'الدرجة ليست ضماناً للنتيجة' : 'Scores do not guarantee outcomes'}</span></div>
          <div ref={listRef} onScroll={(e) => setScrollTop(e.currentTarget.scrollTop)} className="mt-3 max-h-[calc(100vh-330px)] min-h-[360px] overflow-auto rounded-xl" role="region" aria-label={ar ? 'قائمة الفرص' : 'Opportunity list'}>
            {filtered.length === 0 ? <div className="p-10 text-center text-xs text-slate-500">{ar ? 'لا توجد نتائج مطابقة أو لم تصل بيانات الماسح بعد.' : 'No matching results or scanner data has not arrived yet.'}</div> : <div style={{ height: filtered.length * rowHeight, position: 'relative' }}><div style={{ position: 'absolute', top: start * rowHeight, left: 0, right: 0 }} className="space-y-3">{shown.map((coin) => <div key={coin.symbol} style={{ minHeight: rowHeight - 12 }}><SignalCard coin={coin} btcRegime={btcRegime} lang={lang} onInspect={() => onNavigate('/scanner')} /></div>)}</div></div>}
          </div>
        </section>

        <section className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-5">
          {[
            { title: ar ? 'تحليل الصفقة' : 'Trade Intelligence', desc: ar ? 'الشارت والسيولة والمحلل — مرحلة لاحقة' : 'Chart, flow and analyst — later phase', icon: Target },
            { title: ar ? 'النتائج والأداء' : 'Results & Performance', desc: ar ? 'فصل نتائج الإشارات والتجريبي والباكتست' : 'Separate signal, paper and backtest outcomes', icon: BarChart3 },
            { title: ar ? 'مركز الاستراتيجيات' : 'Strategy Center', desc: ar ? 'الكتالوج ومصادر الكود' : 'Catalog and source evidence', icon: BookOpen },
            { title: ar ? 'التنبيهات والنظام' : 'Alerts & System', desc: ar ? 'الحالة وروابط الإعدادات في الواجهة الكلاسيكية' : 'Status and classic settings links', icon: Bell },
            { title: ar ? 'الواجهة الكلاسيكية' : 'Classic controls', desc: ar ? 'كل إجراءات الكتابة تبقى في الصفحة الأولى' : 'All write actions remain in the original UI', icon: ChevronDown },
          ].map((item) => { const Icon = item.icon; return <div key={item.title} className="rounded-xl border border-[#1B2942] bg-[#0B1220] p-3"><Icon className="h-4 w-4 text-cyan-300" /><h3 className="mt-2 text-xs font-bold text-slate-200">{item.title}</h3><p className="mt-1 text-[10px] leading-5 text-slate-500">{item.desc}</p></div>; })}
        </section>
      </main>
    </div>
  );
};
