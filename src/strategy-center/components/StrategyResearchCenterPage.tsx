import React, { useMemo, useState } from 'react';
import {
  ArrowLeft, ArrowRight, BookOpen, ChevronDown, Code2,
  Database, FileCode2, Filter, Globe, Layers3, Lock, Search, ShieldCheck,
  LogOut,
} from 'lucide-react';
import type { PlatformUser } from '../../engine/platformTypes.ts';
import type { Language } from '../../i18n.ts';
import type { DocumentationStatus, StrategyCenterKind, StrategyField, StrategyRegistryRecord } from '../data/strategyRegistry.ts';
import { useStrategyRegistry } from '../hooks/useStrategyRegistry.ts';
import type { RegistryFilters } from '../utils/registryUtils.ts';
import { displayFieldValue } from '../utils/displayFieldValue.ts';

interface StrategyResearchCenterPageProps {
  lang: Language;
  onToggleLang: () => void;
  currentUser: PlatformUser;
  onNavigate: (path: string) => void;
  onLogout: () => void;
}

type ActiveTab = 'overview' | 'library' | 'results' | 'testing' | 'compatibility' | 'regime' | 'portfolio';

const KIND_LABELS: Record<StrategyCenterKind, { ar: string; en: string }> = {
  entry_strategy: { ar: 'استراتيجية دخول', en: 'Entry strategy' },
  composite_engine: { ar: 'محرك مركّب', en: 'Composite engine' },
  helper_tool: { ar: 'أداة مساعدة', en: 'Helper tool' },
  detection_stage: { ar: 'مرحلة اكتشاف', en: 'Detection stage' },
  research_candidate: { ar: 'مرشح بحثي', en: 'Research candidate' },
};

const DOC_LABELS: Record<DocumentationStatus, { ar: string; en: string }> = {
  verified_from_code: { ar: 'موثق من الكود', en: 'Verified from code' },
  partial: { ar: 'توثيق جزئي', en: 'Partially documented' },
  undocumented: { ar: 'غير موثق', en: 'Undocumented' },
};

const BACKTEST_LABELS = {
  standard_backtest: { ar: 'ضمن الباكتست القياسي', en: 'Standard backtest' },
  dedicated_backtest: { ar: 'باكتست مخصص', en: 'Dedicated backtest' },
  not_in_standard_backtest: { ar: 'غير مدرج في الباكتست القياسي', en: 'Not in standard backtest' },
  not_applicable: { ar: 'غير منطبق', en: 'Not applicable' },
} as const;

const tabs: Array<{ id: ActiveTab; ar: string; en: string; available: boolean }> = [
  { id: 'overview', ar: 'نظرة عامة', en: 'Overview', available: true },
  { id: 'library', ar: 'مكتبة العناصر', en: 'Strategy library', available: true },
  { id: 'results', ar: 'نتائج الرئيسية', en: 'Main page results', available: false },
  { id: 'testing', ar: 'مختبر الاختبارات', en: 'Testing lab', available: false },
  { id: 'compatibility', ar: 'التكامل والتعارض', en: 'Compatibility', available: false },
  { id: 'regime', ar: 'ظروف السوق', en: 'Market regimes', available: false },
  { id: 'portfolio', ar: 'خطط التجميع', en: 'Portfolio plans', available: false },
];

const kindOrder: StrategyCenterKind[] = [
  'entry_strategy', 'composite_engine', 'helper_tool', 'detection_stage', 'research_candidate',
];

function sourceUrl(file: string, line: number) {
  return 'https://github.com/tayebiahmed/Scalping/blob/main/' + file + '#L' + line;
}

function KindBadge({ kind, lang }: { kind: StrategyCenterKind; lang: Language }) {
  return (
    <span className="inline-flex rounded-full border border-slate-700 bg-slate-900 px-2 py-1 text-[10px] font-semibold text-slate-200">
      {lang === 'ar' ? KIND_LABELS[kind].ar : KIND_LABELS[kind].en}
    </span>
  );
}

function DocumentationBadge({ status, lang }: { status: DocumentationStatus; lang: Language }) {
  const tone = status === 'verified_from_code'
    ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-300'
    : status === 'partial'
      ? 'border-amber-500/40 bg-amber-500/10 text-amber-300'
      : 'border-rose-500/40 bg-rose-500/10 text-rose-300';
  return (
    <span className={'inline-flex rounded-full border px-2 py-1 text-[10px] font-semibold ' + tone}>
      {lang === 'ar' ? DOC_LABELS[status].ar : DOC_LABELS[status].en}
    </span>
  );
}

function EvidenceLinks({ record }: { record: StrategyRegistryRecord }) {
  return (
    <div className="flex flex-wrap gap-2">
      {record.evidence.map((source, index) => (
        <a
          key={source.file + source.symbol + index}
          href={sourceUrl(source.file, source.line)}
          target="_blank"
          rel="noreferrer"
          className="inline-flex max-w-full items-center gap-1 rounded-md border border-slate-700 bg-slate-950 px-2 py-1 text-[10px] text-cyan-300 hover:border-cyan-500/60"
        >
          <FileCode2 className="h-3 w-3 shrink-0" />
          <span className="truncate">{source.file}:{source.line}</span>
        </a>
      ))}
    </div>
  );
}

export const StrategyResearchCenterPage: React.FC<StrategyResearchCenterPageProps> = ({
  lang, onToggleLang, currentUser, onNavigate, onLogout,
}) => {
  const isAr = lang === 'ar';
  const BackIcon = isAr ? ArrowRight : ArrowLeft;
  const [activeTab, setActiveTab] = useState<ActiveTab>('overview');
  const [selectedId, setSelectedId] = useState('scalpingExplosion');
  const [filters, setFilters] = useState<RegistryFilters>({
    query: '', kind: 'all', documentationStatus: 'all', timeframe: '', sort: 'name',
  });
  const { records, filteredRecords, counts, completionPct } = useStrategyRegistry(filters);
  const selected = useMemo(
    () => records.find((record) => record.id === selectedId) ?? records[0],
    [records, selectedId],
  );

  const requiredFieldSpecs = [
    { key: 'logic', labelAr: 'المنطق الفعلي', labelEn: 'Actual logic' },
    { key: 'indicators', labelAr: 'المؤشرات المستخدمة', labelEn: 'Indicators used' },
    { key: 'entry', labelAr: 'شروط الدخول / الإشارة', labelEn: 'Entry / signal conditions' },
    { key: 'exit', labelAr: 'شروط الخروج', labelEn: 'Exit conditions' },
    { key: 'invalidation', labelAr: 'إلغاء الإشارة', labelEn: 'Signal invalidation' },
    { key: 'filters', labelAr: 'الفلاتر', labelEn: 'Filters' },
    { key: 'risk', labelAr: 'إدارة المخاطر', labelEn: 'Risk management' },
    { key: 'defaults', labelAr: 'الإعدادات الافتراضية', labelEn: 'Default settings' },
  ];
  const detailFields: StrategyField[] = selected
    ? requiredFieldSpecs.map((spec) => selected.fields.find((field) => field.key === spec.key) ?? ({
        ...spec,
        valueAr: 'غير موثق',
        valueEn: 'Undocumented',
        evidence: selected.evidence.slice(0, 1),
      }))
    : [];

  const updateFilter = <K extends keyof RegistryFilters,>(key: K, value: RegistryFilters[K]) => {
    setFilters((previous) => ({ ...previous, [key]: value }));
  };

  const countCards = [
    { kind: 'entry_strategy' as const, value: counts.entry_strategy },
    { kind: 'composite_engine' as const, value: counts.composite_engine },
    { kind: 'helper_tool' as const, value: counts.helper_tool },
    { kind: 'detection_stage' as const, value: counts.detection_stage },
    { kind: 'research_candidate' as const, value: counts.research_candidate },
  ];

  return (
    <div dir={isAr ? 'rtl' : 'ltr'} className="min-h-screen w-full overflow-x-hidden bg-[#060A13] text-slate-100">
      <header className="sticky top-0 z-30 flex min-h-16 flex-wrap items-center justify-between gap-3 border-b border-[#1B2942] bg-[#080E1A]/95 px-3 py-3 backdrop-blur sm:px-5 lg:px-8">
        <div className="flex min-w-0 items-center gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-cyan-500/30 bg-cyan-500/10">
            <Layers3 className="h-5 w-5 text-cyan-300" />
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="truncate text-sm font-extrabold sm:text-base">
                {isAr ? 'مركز بحث وتوثيق الاستراتيجيات' : 'Strategy Research & Intelligence Center'}
              </h1>
              <span className="inline-flex items-center gap-1 rounded-md border border-emerald-500/40 bg-emerald-500/10 px-2 py-0.5 text-[10px] font-bold text-emerald-300">
                <Lock className="h-3 w-3" /> {isAr ? 'مستقل · قراءة فقط' : 'Standalone · Read only'}
              </span>
            </div>
            <p className="hidden truncate text-[11px] text-slate-400 sm:block">
              {isAr ? 'جرد ثابت مستند إلى الكود الفعلي — لا يقرأ نتائج التشغيل ولا يغيّرها' : 'Static code-evidenced inventory — no runtime results read or modified'}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <button onClick={() => onNavigate('/scanner')} className="rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-xs font-semibold hover:border-cyan-500/50">
            <BackIcon className="inline h-3.5 w-3.5" /> {isAr ? 'الصفحة الرئيسية' : 'Main scanner'}
          </button>
          <button onClick={onToggleLang} aria-label="Toggle language" className="rounded-lg border border-slate-700 bg-slate-900 p-2 text-xs hover:border-cyan-500/50">
            <Globe className="inline h-4 w-4" /> {isAr ? 'EN' : 'AR'}
          </button>
          <span className="hidden max-w-[130px] truncate text-[10px] text-slate-400 lg:inline">{currentUser.displayName}</span>
          <button onClick={onLogout} aria-label={isAr ? 'تسجيل الخروج' : 'Sign out'} className="rounded-lg border border-slate-700 bg-slate-900 p-2 text-slate-300 hover:border-rose-500/50">
            <LogOut className="h-4 w-4" />
          </button>
        </div>
      </header>

      <main className="mx-auto w-full max-w-[1680px] space-y-5 p-3 sm:p-5 lg:p-7">
        <section className="rounded-2xl border border-[#1B2942] bg-[#0B1220] p-4 sm:p-5">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <div className="flex items-center gap-2 text-xs font-bold text-cyan-300">
                <ShieldCheck className="h-4 w-4" /> {isAr ? 'المرحلة 1 · الهيكل والجرد' : 'Phase 1 · Structure & Inventory'}
              </div>
              <h2 className="mt-2 text-lg font-extrabold sm:text-xl">
                {isAr ? 'مصدر الحقيقة: سجل موثق من ملفات المصدر' : 'Source of truth: repository-backed registry'}
              </h2>
              <p className="mt-1 max-w-3xl text-xs leading-6 text-slate-400">
                {isAr
                  ? 'كل عنصر مصنّف بنوع واحد. تفاصيل الدخول والخروج لا تُستكمل بالتخمين؛ أي معلومة غير موجودة في الدالة تظهر بوضوح على أنها غير موثقة.'
                  : 'Each item has exactly one type. Missing entry/exit details are never guessed and are explicitly marked undocumented.'}
              </p>
            </div>
            <div className="rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-end">
              <div className="text-[10px] text-slate-400">{isAr ? 'اكتمال التوثيق' : 'Documentation completion'}</div>
              <div className="text-2xl font-black tabular-nums text-cyan-300">{completionPct}%</div>
              <div className="text-[10px] text-slate-500">
                {records.filter((item) => item.documentationStatus === 'verified_from_code').length}/{records.length} {isAr ? 'موثق بالكامل' : 'fully verified'}
              </div>
            </div>
          </div>
        </section>

        <nav className="flex gap-2 overflow-x-auto pb-1" aria-label={isAr ? 'أقسام المركز' : 'Center sections'}>
          {tabs.map((tab) => (
            <button
              key={tab.id}
              type="button"
              disabled={!tab.available}
              onClick={() => setActiveTab(tab.id)}
              className={[
                'shrink-0 rounded-lg border px-3 py-2 text-xs font-semibold transition-colors',
                activeTab === tab.id ? 'border-cyan-400/50 bg-cyan-400/10 text-cyan-200' : 'border-slate-700 bg-slate-900 text-slate-300',
                !tab.available ? 'cursor-not-allowed opacity-45' : 'hover:border-cyan-500/50',
              ].join(' ')}
              title={!tab.available ? (isAr ? 'المرحلة القادمة' : 'Upcoming phase') : undefined}
            >
              {isAr ? tab.ar : tab.en}
              {!tab.available && <span className="ms-2 text-[9px] text-amber-300">{isAr ? 'قريباً' : 'Soon'}</span>}
            </button>
          ))}
        </nav>

        {activeTab === 'overview' && (
          <section className="space-y-4">
            <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-5">
              {countCards.map((card) => (
                <div key={card.kind} className="rounded-xl border border-[#1B2942] bg-[#0B1220] p-4">
                  <div className="text-[11px] leading-5 text-slate-400">{isAr ? KIND_LABELS[card.kind].ar : KIND_LABELS[card.kind].en}</div>
                  <div className="mt-1 text-3xl font-black tabular-nums">{card.value}</div>
                </div>
              ))}
            </div>
            <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
              <div className="rounded-xl border border-[#1B2942] bg-[#0B1220] p-4">
                <h3 className="flex items-center gap-2 text-sm font-bold"><BookOpen className="h-4 w-4 text-cyan-300" /> {isAr ? 'حالة الجرد' : 'Inventory status'}</h3>
                <div className="mt-3 space-y-3">
                  {kindOrder.map((kind) => (
                    <div key={kind}>
                      <div className="mb-1 flex justify-between gap-3 text-xs">
                        <span className="text-slate-300">{isAr ? KIND_LABELS[kind].ar : KIND_LABELS[kind].en}</span>
                        <strong className="tabular-nums">{counts[kind]}</strong>
                      </div>
                      <div className="h-1.5 overflow-hidden rounded-full bg-slate-800">
                        <div className="h-full rounded-full bg-cyan-500" style={{ width: records.length ? (counts[kind] / records.length * 100) + '%' : '0%' }} />
                      </div>
                    </div>
                  ))}
                </div>
              </div>
              <div className="rounded-xl border border-[#1B2942] bg-[#0B1220] p-4">
                <h3 className="flex items-center gap-2 text-sm font-bold"><Database className="h-4 w-4 text-emerald-300" /> {isAr ? 'حدود المرحلة الحالية' : 'Current phase boundaries'}</h3>
                <ul className="mt-3 space-y-2 text-xs leading-6 text-slate-300">
                  <li>• {isAr ? 'السجل ثابت ومأخوذ من الكود؛ لا توجد قاعدة بيانات جديدة.' : 'Registry is static and code-derived; no new database.'}</li>
                  <li>• {isAr ? 'لا توجد قراءة لنتائج الصفحة الرئيسية في هذه المرحلة.' : 'Main-page runtime results are not read in this phase.'}</li>
                  <li>• {isAr ? 'لا يوجد Gemini أو Backtest أو تنفيذ تداول.' : 'No Gemini, backtesting, or trading execution.'}</li>
                  <li>• {isAr ? 'قائمة المرشحات البحثية فارغة حتى تتم مراجعة مرشح فعلي.' : 'Research-candidate list remains empty until an actual candidate is reviewed.'}</li>
                </ul>
                <button onClick={() => setActiveTab('library')} className="mt-4 rounded-lg border border-cyan-500/40 bg-cyan-500/10 px-3 py-2 text-xs font-bold text-cyan-200 hover:bg-cyan-500/20">
                  {isAr ? 'فتح مكتبة العناصر' : 'Open registry'} <ChevronDown className="ms-1 inline h-3 w-3" />
                </button>
              </div>
            </div>
          </section>
        )}

        {activeTab === 'library' && (
          <section className="space-y-4">
            <div className="rounded-xl border border-[#1B2942] bg-[#0B1220] p-3 sm:p-4">
              <div className="mb-3 flex items-center gap-2 text-sm font-bold"><Filter className="h-4 w-4 text-cyan-300" /> {isAr ? 'البحث والتصفية' : 'Search & filters'}</div>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 xl:grid-cols-5">
                <label className="relative">
                  <Search className="absolute start-3 top-2.5 h-4 w-4 text-slate-500" />
                  <input value={filters.query} onChange={(event) => updateFilter('query', event.target.value)} placeholder={isAr ? 'ابحث بالاسم أو الدالة أو الملف...' : 'Search name, function or file...'} className="w-full rounded-lg border border-slate-700 bg-slate-950 py-2 ps-9 pe-3 text-xs outline-none focus:border-cyan-500" />
                </label>
                <select value={filters.kind} onChange={(event) => updateFilter('kind', event.target.value as RegistryFilters['kind'])} className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs">
                  <option value="all">{isAr ? 'كل الأنواع' : 'All types'}</option>
                  {kindOrder.map((kind) => <option key={kind} value={kind}>{isAr ? KIND_LABELS[kind].ar : KIND_LABELS[kind].en}</option>)}
                </select>
                <select value={filters.documentationStatus} onChange={(event) => updateFilter('documentationStatus', event.target.value as RegistryFilters['documentationStatus'])} className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs">
                  <option value="all">{isAr ? 'كل حالات التوثيق' : 'All documentation states'}</option>
                  <option value="verified_from_code">{isAr ? 'موثق من الكود' : 'Verified from code'}</option>
                  <option value="partial">{isAr ? 'توثيق جزئي' : 'Partial'}</option>
                  <option value="undocumented">{isAr ? 'غير موثق' : 'Undocumented'}</option>
                </select>
                <input value={filters.timeframe} onChange={(event) => updateFilter('timeframe', event.target.value)} placeholder={isAr ? 'الإطار الزمني مثل 5m' : 'Timeframe e.g. 5m'} className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs outline-none focus:border-cyan-500" />
                <select value={filters.sort} onChange={(event) => updateFilter('sort', event.target.value as RegistryFilters['sort'])} className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs">
                  <option value="name">{isAr ? 'ترتيب بالاسم' : 'Sort by name'}</option>
                  <option value="kind">{isAr ? 'ترتيب بالنوع' : 'Sort by type'}</option>
                  <option value="documentation">{isAr ? 'ترتيب بحالة التوثيق' : 'Sort by documentation'}</option>
                </select>
              </div>
              <div className="mt-3 text-[11px] text-slate-500">{isAr ? 'عدد العناصر المطابقة: ' : 'Matching records: '}{filteredRecords.length} / {records.length}</div>
            </div>

            <div className="grid grid-cols-1 gap-4 2xl:grid-cols-[minmax(0,1.15fr)_minmax(420px,0.85fr)]">
              <div className="min-w-0 overflow-hidden rounded-xl border border-[#1B2942] bg-[#0B1220]">
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[720px] text-start text-xs">
                    <thead className="bg-slate-950 text-slate-400">
                      <tr>
                        <th className="px-3 py-3 text-start font-semibold">{isAr ? 'العنصر' : 'Item'}</th>
                        <th className="px-3 py-3 text-start font-semibold">{isAr ? 'النوع' : 'Type'}</th>
                        <th className="px-3 py-3 text-start font-semibold">{isAr ? 'التوثيق' : 'Documentation'}</th>
                        <th className="px-3 py-3 text-start font-semibold">{isAr ? 'الإطارات' : 'Timeframes'}</th>
                        <th className="px-3 py-3 text-start font-semibold">{isAr ? 'التفعيل الافتراضي' : 'Default'}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {filteredRecords.map((record) => (
                        <tr key={record.id} onClick={() => setSelectedId(record.id)} className={'cursor-pointer border-t border-slate-800/80 hover:bg-cyan-500/5 ' + (selectedId === record.id ? 'bg-cyan-500/10' : '')}>
                          <td className="px-3 py-3">
                            <div className="font-bold text-slate-100">{isAr ? record.nameAr : record.nameEn}</div>
                            <div className="mt-1 font-mono text-[10px] text-slate-500">{record.id}</div>
                          </td>
                          <td className="px-3 py-3"><KindBadge kind={record.kind} lang={lang} /></td>
                          <td className="px-3 py-3"><DocumentationBadge status={record.documentationStatus} lang={lang} /></td>
                          <td className="max-w-[170px] px-3 py-3 text-slate-400">{isAr ? record.timeframesAr : record.timeframesEn}</td>
                          <td className="px-3 py-3 text-slate-300">{record.defaultEnabled === null ? '—' : record.defaultEnabled ? (isAr ? 'مفعّلة' : 'Enabled') : (isAr ? 'معطّلة' : 'Disabled')}</td>
                        </tr>
                      ))}
                      {filteredRecords.length === 0 && <tr><td colSpan={5} className="px-4 py-10 text-center text-slate-500">{isAr ? 'لا توجد عناصر مطابقة.' : 'No matching records.'}</td></tr>}
                    </tbody>
                  </table>
                </div>
              </div>

              {selected && (
                <aside className="min-w-0 space-y-3 rounded-xl border border-[#1B2942] bg-[#0B1220] p-4">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="text-[10px] font-bold uppercase tracking-wider text-cyan-300">{isAr ? 'تفاصيل العنصر' : 'Record details'}</div>
                      <h3 className="mt-1 text-base font-extrabold">{isAr ? selected.nameAr : selected.nameEn}</h3>
                      <div className="mt-1 font-mono text-[10px] text-slate-500">{selected.id}</div>
                    </div>
                    <div className="flex flex-wrap gap-1"><KindBadge kind={selected.kind} lang={lang} /><DocumentationBadge status={selected.documentationStatus} lang={lang} /></div>
                  </div>
                  <div className="rounded-lg border border-slate-800 bg-slate-950 p-3 text-xs">
                    <div className="mb-1 text-[10px] text-slate-500">{isAr ? 'الأطر الزمنية' : 'Timeframes'}</div>
                    <div className="leading-6 text-slate-200">{isAr ? selected.timeframesAr : selected.timeframesEn}</div>
                    <div className="mt-2 flex flex-wrap gap-3 text-[11px] text-slate-400">
                      <span>{isAr ? 'الافتراضي: ' : 'Default: '}{selected.defaultEnabled === null ? 'N/A' : selected.defaultEnabled ? (isAr ? 'مفعّل' : 'Enabled') : (isAr ? 'معطّل' : 'Disabled')}</span>
                      <span>{isAr ? 'الباكتست: ' : 'Backtest: '}{isAr ? BACKTEST_LABELS[selected.backtestStatus].ar : BACKTEST_LABELS[selected.backtestStatus].en}</span>
                    </div>
                  </div>
                  <div className="space-y-2">
                    {detailFields.map((field) => {
                      const displayedValue = displayFieldValue(isAr ? field.valueAr : field.valueEn, lang);
                      const undocumented = displayedValue === 'غير موثق' || displayedValue === 'Undocumented';
                      return (
                        <div key={field.key} className="rounded-lg border border-slate-800 bg-[#080E1A] p-3">
                          <div className="mb-1 flex flex-wrap items-center justify-between gap-2">
                            <h4 className="text-xs font-bold text-slate-100">{isAr ? field.labelAr : field.labelEn}</h4>
                            <span className={'text-[9px] font-semibold ' + (undocumented ? 'text-amber-300' : 'text-emerald-300')}>
                              {undocumented ? (isAr ? 'غير موثق' : 'Undocumented') : (isAr ? 'موجود في الكود' : 'Present in code')}
                            </span>
                          </div>
                          <p className="text-xs leading-6 text-slate-300">{displayedValue}</p>
                          <div className="mt-2 flex flex-wrap gap-1.5">
                            {field.evidence.map((source, index) => (
                              <a key={source.file + index} href={sourceUrl(source.file, source.line)} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-[10px] text-cyan-300 hover:underline">
                                <Code2 className="h-3 w-3" /> {source.file}:{source.line}
                              </a>
                            ))}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                  <div className="border-t border-slate-800 pt-3">
                    <div className="mb-2 text-[10px] font-bold text-slate-400">{isAr ? 'مراجع المصدر الأساسية' : 'Primary source references'}</div>
                    <EvidenceLinks record={selected} />
                  </div>
                </aside>
              )}
            </div>
          </section>
        )}
      </main>
    </div>
  );
};
