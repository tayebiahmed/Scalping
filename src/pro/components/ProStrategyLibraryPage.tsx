import React, { useMemo, useState } from 'react';
import { ArrowLeft, BookOpen, LogOut, Search } from 'lucide-react';
import {
  IMPLEMENTED_STRATEGIES,
  SUPPORTING_CAPABILITIES,
  ALL_RESEARCH_CANDIDATES,
  EXECUTION_METHODS,
  RESEARCH_MODELS,
} from '../../engine/strategyCatalog.ts';
import type { Language } from '../../engine/types.ts';
import { strategyRegistry } from '../data/strategyResearchRegistry.ts';

interface Props {
  lang: Language;
  onNavigate: (path: string) => void;
  onLogout: () => void;
}
type Filter = 'all' | 'entry' | 'composite' | 'supporting' | 'research';

export const ProStrategyLibraryPage: React.FC<Props> = ({ lang, onNavigate, onLogout }) => {
  const ar = lang === 'ar';
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<Filter>('all');
  const [evidence, setEvidence] = useState(false);
  const [expandedRecord, setExpandedRecord] = useState<string | null>(null);

  const records = useMemo(() => {
    const rows = [
      ...IMPLEMENTED_STRATEGIES.map((item) => ({
        ...item,
        group: item.kind === 'implemented_entry_strategy' ? 'entry' : 'composite',
      })),
      ...SUPPORTING_CAPABILITIES.map((item) => ({ ...item, group: 'supporting' })),
      ...ALL_RESEARCH_CANDIDATES.map(([id, nameEn, nameAr, _kind, descriptionAr]) => ({
        id,
        nameEn,
        nameAr,
        kind: 'research_candidate',
        status: 'research_only',
        backtest: 'not_implemented',
        sourceFiles: [],
        sourceSymbols: [],
        descriptionAr,
        descriptionEn: descriptionAr,
        group: 'research',
      })),
    ];
    const q = query.trim().toLowerCase();
    return rows.filter((item) => {
      const text = [item.id, item.nameEn, item.nameAr, item.descriptionAr, item.descriptionEn].join(' ').toLowerCase();
      return (!q || text.includes(q)) && (filter === 'all' || item.group === filter);
    });
  }, [query, filter]);

  const statusLabel = (status: string) => {
    const labels: Record<string, string> = ar ? {
      implemented_and_backtested: 'منفذة ولها اختبار تاريخي',
      implemented_dedicated_backtest: 'منفذة ولها اختبار مخصص',
      implemented_not_independently_backtested: 'منفذة دون اختبار مستقل',
      supporting_component: 'مكوّن مساعد',
      research_only: 'مرشح بحثي غير منفذ',
      not_verified_in_repository: 'غير مثبت في المستودع',
    } : {
      implemented_and_backtested: 'Implemented; standard backtest',
      implemented_dedicated_backtest: 'Implemented; dedicated backtest',
      implemented_not_independently_backtested: 'Implemented; not independently backtested',
      supporting_component: 'Supporting component',
      research_only: 'Research candidate; not implemented',
      not_verified_in_repository: 'Not verified in repository',
    };
    return labels[status] || status;
  };

  return (
    <div dir={ar ? 'rtl' : 'ltr'} className="min-h-screen bg-[#060A13] text-slate-100">
      <header className="sticky top-0 z-20 flex flex-wrap items-center justify-between gap-3 border-b border-[#1B2942] bg-[#080E1A]/95 px-4 py-3">
        <div className="flex items-center gap-3">
          <BookOpen className="h-6 w-6 text-cyan-300" />
          <div><h1 className="font-black">ScalpingDZ <span className="text-cyan-300">Pro</span></h1><p className="text-[10px] text-slate-500">{ar ? 'مكتبة الاستراتيجيات الموحدة' : 'Unified strategy library'}</p></div>
        </div>
        <div className="flex gap-2">
          <button onClick={() => onNavigate('/pro')} className="rounded-lg border border-slate-700 px-3 py-2 text-xs"><ArrowLeft className="inline h-3 w-3" /> {ar ? 'لوحة القيادة' : 'Command Center'}</button><button onClick={() => onNavigate('/pro/strategy-intelligence')} className="rounded-lg border border-cyan-400/30 bg-cyan-400/10 px-3 py-2 text-xs text-cyan-200">{ar ? 'مركز ذكاء الاستراتيجيات' : 'Strategy Intelligence'}</button><button onClick={() => onNavigate('/pro/quant')} className="rounded-lg border border-cyan-400/30 bg-cyan-400/10 px-3 py-2 text-xs text-cyan-200">{ar ? 'البحث الكمي' : 'Quant Research'}</button><button onClick={() => onNavigate('/pro/research')} className="rounded-lg border border-cyan-400/30 bg-cyan-400/10 px-3 py-2 text-xs text-cyan-200">{ar ? 'مختبر الإشارات' : 'Signal Research'}</button><button onClick={() => onNavigate('/pro/intelligence')} className="rounded-lg border border-cyan-400/30 bg-cyan-400/10 px-3 py-2 text-xs text-cyan-200">{ar ? 'التحليل الفني' : 'Trade Intelligence'}</button><button onClick={() => onNavigate('/pro/performance')} className="rounded-lg border border-cyan-400/30 bg-cyan-400/10 px-3 py-2 text-xs text-cyan-200">{ar ? 'الأداء والتدريب' : 'Performance & Training'}</button><button onClick={() => onNavigate('/pro/system')} className="rounded-lg border border-cyan-400/30 bg-cyan-400/10 px-3 py-2 text-xs text-cyan-200">{ar ? 'التنبيهات والنظام' : 'Alerts & System'}</button><button onClick={() => onNavigate('/pro/opportunities')} className="rounded-lg border border-cyan-400/30 bg-cyan-400/10 px-3 py-2 text-xs text-cyan-200">{ar ? 'ذكاء الفرص' : 'Opportunity Intel'}</button><button onClick={() => onNavigate('/pro/engines')} className="rounded-lg border border-cyan-400/30 bg-cyan-400/10 px-3 py-2 text-xs text-cyan-200">{ar ? 'محركات السوق' : 'Market Engines'}</button>
          <button onClick={onLogout} aria-label="Sign out" className="rounded-lg border border-slate-700 p-2"><LogOut className="h-4 w-4" /></button>
        </div>
      </header>
      <main className="mx-auto max-w-[1500px] space-y-5 p-4 sm:p-6">
        <section className="rounded-2xl border border-[#1B2942] bg-gradient-to-br from-[#10223A] to-[#0B1220] p-5">
          <h2 className="text-xl font-black">{ar ? 'مكتبة الاستراتيجيات والأدوات' : 'Strategies & Research Library'}</h2>
          <p className="mt-2 max-w-3xl text-xs leading-6 text-slate-400">{ar ? 'سجل موحد يميز بين استراتيجيات الدخول المنفذة والمحركات المركبة والفلاتر المساعدة والمرشحات البحثية. هذه المكتبة وصفية ولا تغير تشغيل المحركات.' : 'A canonical registry distinguishing implemented entry strategies, composite engines, supporting filters and research candidates. This library is descriptive and does not change runtime behavior.'}</p>
          <div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-4">
            {[
              [ar ? 'استراتيجيات دخول' : 'Entry strategies', IMPLEMENTED_STRATEGIES.filter(x => x.kind === 'implemented_entry_strategy').length],
              [ar ? 'محركات مركبة' : 'Composite engines', IMPLEMENTED_STRATEGIES.filter(x => x.kind === 'implemented_composite_engine').length],
              [ar ? 'أدوات مساعدة' : 'Supporting tools', SUPPORTING_CAPABILITIES.length],
              [ar ? 'مرشحات بحثية' : 'Research candidates', ALL_RESEARCH_CANDIDATES.length],
            ].map(([label, value]) => <div key={String(label)} className="rounded-xl border border-slate-700 bg-[#07101D] p-3"><div className="text-[10px] text-slate-500">{label}</div><div className="mt-1 text-2xl font-black">{value}</div></div>)}
          </div>
        </section>
        <section className="flex flex-wrap gap-2 rounded-xl border border-[#1B2942] bg-[#0B1220] p-3">
          <label className="relative min-w-[220px] flex-1"><Search className="absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" /><input value={query} onChange={e => setQuery(e.target.value)} placeholder={ar ? 'ابحث عن استراتيجية...' : 'Search strategies...'} className="w-full rounded-lg border border-slate-700 bg-[#07101D] py-2 ps-9 pe-3 text-xs" /></label>
          <select value={filter} onChange={e => setFilter(e.target.value as Filter)} className="rounded-lg border border-slate-700 bg-[#07101D] px-3 py-2 text-xs">
            <option value="all">{ar ? 'كل التصنيفات' : 'All categories'}</option><option value="entry">{ar ? 'استراتيجيات دخول' : 'Entry strategies'}</option><option value="composite">{ar ? 'محركات مركبة' : 'Composite engines'}</option><option value="supporting">{ar ? 'أدوات مساعدة' : 'Supporting tools'}</option><option value="research">{ar ? 'مرشحات بحثية' : 'Research candidates'}</option>
          </select>
          <button onClick={() => setEvidence(v => !v)} className="rounded-lg border border-cyan-400/30 bg-cyan-400/10 px-3 py-2 text-xs text-cyan-200">{evidence ? (ar ? 'إخفاء الأدلة' : 'Hide evidence') : (ar ? 'عرض الأدلة' : 'Show evidence')}</button>
        </section>
        <div className="text-xs text-slate-500">{ar ? 'العناصر المعروضة: ' + records.length : 'Records shown: ' + records.length}</div>
        <section className="grid grid-cols-1 gap-3 xl:grid-cols-2">
          {records.map(item => <article key={item.id} className="rounded-2xl border border-[#1B2942] bg-[#0B1220] p-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="min-w-0"><div className="flex flex-wrap items-center gap-2"><h3 className="font-bold">{ar ? item.nameAr : item.nameEn}</h3><span className="rounded border border-slate-700 px-2 py-1 font-mono text-[9px] text-slate-500">{item.id}</span></div><p className="mt-2 text-xs leading-6 text-slate-400">{ar ? item.descriptionAr : item.descriptionEn}</p></div>
              <span className="rounded-lg bg-slate-800 px-2 py-1 text-[10px] text-cyan-200">{statusLabel(item.status)}</span>
            </div>
            <div className="mt-3 flex flex-wrap gap-3 text-[10px] text-slate-500"><span>{ar ? 'التصنيف' : 'Type'}: {item.kind}</span><span>{ar ? 'الاختبار' : 'Backtest'}: {item.backtest}</span>{'runtimeStrategyId' in item && item.runtimeStrategyId ? <span>Runtime ID: {item.runtimeStrategyId}</span> : null}</div>
            {evidence ? <div className="mt-3 border-t border-slate-800 pt-3"><div className="text-[10px] font-bold text-cyan-200">{ar ? 'مصادر التحقق' : 'Source evidence'}</div>{item.sourceFiles.length ? <ul className="mt-2 space-y-1">{item.sourceFiles.map(file => <li key={file} className="break-all font-mono text-[10px] text-slate-400">{file}</li>)}</ul> : <p className="mt-2 text-[10px] text-amber-300">{ar ? 'لا يوجد تنفيذ مثبت؛ هذا مرشح بحثي فقط.' : 'No implementation verified; research candidate only.'}</p>}{item.sourceSymbols.length ? <p className="mt-2 break-words text-[10px] text-slate-500">{item.sourceSymbols.join(' · ')}</p> : null}</div> : null}
          </article>)}
        </section>
        <section className="space-y-3">
          <div><h2 className="text-base font-black">{ar ? 'التوثيق الفني التفصيلي' : 'Detailed technical research'}</h2><p className="mt-1 text-[10px] text-slate-500">{ar ? 'مواصفات موثقة من الكود مع روابط الملف ورقم السطر؛ العناصر المساعدة لا تُصنف كاستراتيجيات دخول.' : 'Code-backed specifications with source file and line references; supporting components are not classified as entry strategies.'}</p></div>
          <div className="grid grid-cols-1 gap-2 xl:grid-cols-2">
            {strategyRegistry.filter(record => {
              const q = query.trim().toLowerCase();
              return !q || [record.id, record.nameAr, record.nameEn, ...record.fields.map(field => field.valueAr + ' ' + field.valueEn)].join(' ').toLowerCase().includes(q);
            }).map(record => (
              <article key={record.id} className="rounded-xl border border-[#1B2942] bg-[#0B1220] p-3">
                <button type="button" onClick={() => setExpandedRecord(expandedRecord === record.id ? null : record.id)} className="flex w-full flex-wrap items-center justify-between gap-2 text-start">
                  <span><b className="text-xs">{ar ? record.nameAr : record.nameEn}</b><span className="ms-2 text-[9px] text-slate-500">{record.kind}</span></span>
                  <span className="text-[10px] text-cyan-200">{expandedRecord === record.id ? (ar ? 'إخفاء التفاصيل' : 'Hide details') : (ar ? 'التفاصيل' : 'Details')}</span>
                </button>
                <div className="mt-2 flex flex-wrap gap-3 text-[9px] text-slate-500"><span>{ar ? 'التوثيق' : 'Documentation'}: {record.documentationStatus}</span><span>{ar ? 'الاختبار' : 'Backtest'}: {record.backtestStatus}</span><span>{ar ? 'مفعّلة افتراضياً' : 'Default enabled'}: {record.defaultEnabled === null ? '—' : record.defaultEnabled ? (ar ? 'نعم' : 'Yes') : (ar ? 'لا' : 'No')}</span></div>
                {expandedRecord === record.id ? <div className="mt-3 space-y-3 border-t border-slate-800 pt-3">
                  {record.fields.map(field => <div key={field.key}><div className="text-[10px] font-bold text-cyan-200">{ar ? field.labelAr : field.labelEn}</div><p className="mt-1 text-[10px] leading-5 text-slate-300">{ar ? field.valueAr : field.valueEn}</p><div className="mt-1 space-y-1">{field.evidence.map((ref, index) => <div key={field.key + index} className="break-all font-mono text-[9px] text-slate-600">{ref.file}:{ref.line} — {ref.symbol}</div>)}</div></div>)}
                </div> : null}
              </article>
            ))}
          </div>
        </section>
        <section className="grid grid-cols-1 gap-3 md:grid-cols-2">
          <article className="rounded-xl border border-[#1B2942] bg-[#0B1220] p-4"><h3 className="font-bold">{ar ? 'نماذج بحثية' : 'Research models'}</h3><p className="mt-2 text-xs text-slate-400">{RESEARCH_MODELS.map(x => x.nameEn).join(' · ')}</p></article>
          <article className="rounded-xl border border-[#1B2942] bg-[#0B1220] p-4"><h3 className="font-bold">{ar ? 'طرق إدارة المركز' : 'Position-management methods'}</h3><p className="mt-2 text-xs text-slate-400">{EXECUTION_METHODS.map(x => x.nameEn).join(' · ')}</p></article>
        </section>
      </main>
    </div>
  );
};
