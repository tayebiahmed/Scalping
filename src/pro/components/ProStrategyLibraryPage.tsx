import React, { useMemo, useState } from 'react';
import {
  ArrowLeft,
  BookOpen,
  CheckCircle2,
  Clock,
  GitCommitHorizontal,
  LogOut,
  Search,
  SlidersHorizontal,
} from 'lucide-react';
import {
  ALL_RESEARCH_CANDIDATES,
  EXECUTION_METHODS,
  IMPLEMENTED_STRATEGIES,
  RESEARCH_MODELS,
  SUPPORTING_CAPABILITIES,
} from '../../engine/strategyCatalog.ts';
import type { PlatformStrategy, UnifiedStrategyLifecycleStatus } from '../../engine/platformTypes.ts';
import { mergeUnifiedStrategyRegistry } from '../../engine/proInsights.ts';
import type { Language, ScannerSettings } from '../../engine/types.ts';
import { strategyRegistry } from '../data/strategyResearchRegistry.ts';

interface Props {
  lang: Language;
  platformStrategies?: PlatformStrategy[];
  settings?: ScannerSettings | null;
  onUpdateStrategy?: (
    strategyId: string,
    patch: {
      isEnabled?: boolean;
      status?: UnifiedStrategyLifecycleStatus;
      version?: string;
      note?: string;
      config?: Record<string, unknown>;
    }
  ) => Promise<{ ok: boolean; error?: string } | void>;
  onNavigate: (path: string) => void;
  onLogout: () => void;
}
type Filter = 'all' | 'entry' | 'composite' | 'supporting' | 'research';

const STATUS_BADGE: Record<UnifiedStrategyLifecycleStatus, string> = {
  ACTIVE: 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300',
  TESTING: 'border-purple-400/40 bg-purple-500/15 text-purple-200',
  PAUSED: 'border-amber-400/40 bg-amber-500/15 text-amber-200',
  DISABLED: 'border-rose-500/40 bg-rose-500/15 text-rose-300',
};

export const ProStrategyLibraryPage: React.FC<Props> = ({
  lang,
  platformStrategies,
  settings,
  onUpdateStrategy,
  onNavigate,
  onLogout,
}) => {
  const ar = lang === 'ar';
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<Filter>('all');
  const [statusFilter, setStatusFilter] = useState<'ALL' | UnifiedStrategyLifecycleStatus>('ALL');
  const [evidence, setEvidence] = useState(false);
  const [expandedRecord, setExpandedRecord] = useState<string | null>(null);
  const [expandedHistory, setExpandedHistory] = useState<string | null>(null);
  const [savingId, setSavingId] = useState<string | null>(null);
  const [adminFeedback, setAdminFeedback] = useState<string | null>(null);

  const unifiedRegistry = useMemo(
    () => mergeUnifiedStrategyRegistry(platformStrategies, settings),
    [platformStrategies, settings]
  );

  const filteredUnified = useMemo(() => {
    const q = query.trim().toLowerCase();
    return unifiedRegistry.filter((item) => {
      if (statusFilter !== 'ALL' && item.status !== statusFilter) return false;
      if (!q) return true;
      return [
        item.id,
        item.nameAr,
        item.nameEn,
        item.indicators.join(' '),
        ...item.inclusionRulesAr,
        ...item.inclusionRulesEn,
      ]
        .join(' ')
        .toLowerCase()
        .includes(q);
    });
  }, [unifiedRegistry, query, statusFilter]);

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
    const labels: Record<string, string> = ar
      ? {
          implemented_and_backtested: 'منفذة ولها اختبار تاريخي',
          implemented_dedicated_backtest: 'منفذة ولها اختبار مخصص',
          implemented_not_independently_backtested: 'منفذة دون اختبار مستقل',
          supporting_component: 'مكوّن مساعد',
          research_only: 'مرشح بحثي غير منفذ',
          not_verified_in_repository: 'غير مثبت في المستودع',
        }
      : {
          implemented_and_backtested: 'Implemented; standard backtest',
          implemented_dedicated_backtest: 'Implemented; dedicated backtest',
          implemented_not_independently_backtested: 'Implemented; not independently backtested',
          supporting_component: 'Supporting component',
          research_only: 'Research candidate; not implemented',
          not_verified_in_repository: 'Not verified in repository',
        };
    return labels[status] || status;
  };

  const handleStatusChange = async (id: string, nextStatus: UnifiedStrategyLifecycleStatus) => {
    if (!onUpdateStrategy) return;
    setSavingId(id);
    setAdminFeedback(null);
    try {
      const res = await onUpdateStrategy(id, {
        status: nextStatus,
        isEnabled: nextStatus === 'ACTIVE' || nextStatus === 'TESTING',
        note: `Lifecycle changed to ${nextStatus} from PRO Registry`,
      });
      if (res && res.ok === false) {
        setAdminFeedback(res.error || (ar ? 'تعذر تحديث حالة الاستراتيجية' : 'Failed to update strategy status'));
      } else {
        setAdminFeedback(
          ar ? `تم تحديث حالة ${id} إلى ${nextStatus}` : `Updated ${id} lifecycle status to ${nextStatus}`
        );
      }
    } finally {
      setSavingId(null);
    }
  };

  return (
    <div dir={ar ? 'rtl' : 'ltr'} className="min-h-screen bg-[#060A13] text-slate-100">
      <header className="sticky top-0 z-20 flex flex-wrap items-center justify-between gap-3 border-b border-[#1B2942] bg-[#080E1A]/95 px-4 py-3">
        <div className="flex items-center gap-3">
          <BookOpen className="h-6 w-6 text-cyan-300" />
          <div>
            <h1 className="font-black">
              ScalpingDZ <span className="text-cyan-300">Pro</span>
            </h1>
            <p className="text-[10px] text-slate-500">
              {ar ? 'سجل الاستراتيجيات الموحد ومكتبة التوثيق' : 'Unified Strategy Registry & Technical Catalog'}
            </p>
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          <button onClick={() => onNavigate('/pro')} className="rounded-lg border border-slate-700 px-3 py-2 text-xs">
            <ArrowLeft className="inline h-3 w-3" /> {ar ? 'لوحة القيادة' : 'Command Center'}
          </button>
          <button onClick={() => onNavigate('/pro/strategy-intelligence')} className="rounded-lg border border-cyan-400/30 bg-cyan-400/10 px-3 py-2 text-xs text-cyan-200">
            {ar ? 'ذكاء الاستراتيجيات' : 'Strategy Intelligence'}
          </button>
          <button onClick={() => onNavigate('/pro/opportunities')} className="rounded-lg border border-slate-700 px-3 py-2 text-xs">
            {ar ? 'مركز الفرص' : 'Opportunities'}
          </button>
          <button onClick={() => onNavigate('/pro/performance')} className="rounded-lg border border-slate-700 px-3 py-2 text-xs">
            {ar ? 'الأداء والتدريب' : 'Performance'}
          </button>
          <button onClick={onLogout} aria-label="Sign out" className="rounded-lg border border-slate-700 p-2">
            <LogOut className="h-4 w-4" />
          </button>
        </div>
      </header>

      <main className="mx-auto max-w-[1600px] space-y-6 p-4 sm:p-6">
        {/* Unified Strategy Registry Management Section */}
        <section className="rounded-3xl border border-cyan-400/20 bg-gradient-to-br from-[#10223A] via-[#0B1424] to-[#080E1A] p-5">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div>
              <div className="text-[10px] font-bold tracking-widest text-cyan-300">
                {ar ? 'الباب الرابع · سجل الاستراتيجيات الموحد' : 'SECTION 04 · UNIFIED STRATEGY REGISTRY'}
              </div>
              <h2 className="mt-1.5 text-2xl font-black text-white">
                {ar ? 'إدارة الحالات والإصدارات والشروط الفعلية' : 'Lifecycle Control, Version History & Grounded Criteria'}
              </h2>
              <p className="mt-1.5 max-w-4xl text-xs leading-6 text-slate-400">
                {ar
                  ? 'كل استراتيجية لها معرّف ثابت وإصدار موثق وحالة تشغيل (ACTIVE / PAUSED / TESTING / DISABLED) وشروط إدخال وإبطال مستخرجة حرفياً من كود التنفيذ الفعلي.'
                  : 'Every strategy carries a canonical ID, version history, lifecycle state (ACTIVE / PAUSED / TESTING / DISABLED), and inclusion/exclusion rules grounded directly in the engine code.'}
              </p>
            </div>
          </div>

          <div className="mt-4 flex flex-wrap items-center gap-2">
            {(['ALL', 'ACTIVE', 'TESTING', 'PAUSED', 'DISABLED'] as const).map((st) => (
              <button
                key={st}
                type="button"
                onClick={() => setStatusFilter(st)}
                className={`rounded-lg border px-3 py-1.5 text-xs font-bold ${
                  statusFilter === st
                    ? 'border-cyan-400/50 bg-cyan-400/15 text-cyan-200'
                    : 'border-slate-700 bg-[#07101D] text-slate-400'
                }`}
              >
                {st} ({st === 'ALL' ? unifiedRegistry.length : unifiedRegistry.filter((r) => r.status === st).length})
              </button>
            ))}
          </div>

          {adminFeedback && (
            <div className="mt-3 flex items-center gap-2 rounded-xl border border-emerald-500/35 bg-emerald-500/10 px-4 py-2 text-xs text-emerald-200">
              <CheckCircle2 className="h-4 w-4" />
              <span>{adminFeedback}</span>
            </div>
          )}

          <div className="mt-4 grid grid-cols-1 gap-3 xl:grid-cols-2">
            {filteredUnified.map((strat) => (
              <article key={strat.id} className="rounded-2xl border border-[#1B2942] bg-[#0B1220] p-4">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="text-sm font-black text-white">{ar ? strat.nameAr : strat.nameEn}</h3>
                      <span className="rounded border border-slate-700 px-2 py-0.5 font-mono text-[10px] text-slate-400">
                        {strat.id}
                      </span>
                      <span className="rounded border border-cyan-400/30 bg-cyan-400/10 px-2 py-0.5 font-mono text-[10px] text-cyan-200">
                        v{strat.version}
                      </span>
                    </div>
                    <div className="mt-1 text-[10px] text-slate-500">
                      {ar ? 'الإطار الافتراضي' : 'Default TF'}: <b className="font-mono text-slate-300">{strat.defaultTimeframe}</b>
                      {' · '}
                      {strat.backtestReference}
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className={`rounded-lg border px-2.5 py-1 font-mono text-[10px] font-bold ${STATUS_BADGE[strat.status]}`}>
                      {strat.status}
                    </span>
                    {onUpdateStrategy && (
                      <select
                        disabled={savingId === strat.id}
                        value={strat.status}
                        onChange={(e) => void handleStatusChange(strat.id, e.target.value as UnifiedStrategyLifecycleStatus)}
                        className="rounded-lg border border-slate-700 bg-[#07101D] px-2 py-1 text-[10px] text-slate-200"
                        aria-label={`Change status for ${strat.id}`}
                      >
                        <option value="ACTIVE">ACTIVE</option>
                        <option value="TESTING">TESTING</option>
                        <option value="PAUSED">PAUSED</option>
                        <option value="DISABLED">DISABLED</option>
                      </select>
                    )}
                  </div>
                </div>

                {/* Real Indicators Used */}
                <div className="mt-3 flex flex-wrap gap-1.5">
                  {strat.indicators.map((ind) => (
                    <span key={ind} className="rounded-md border border-slate-800 bg-[#07101D] px-2 py-0.5 text-[10px] text-slate-300">
                      {ind}
                    </span>
                  ))}
                </div>

                {/* Inclusion / Exclusion Rules */}
                <div className="mt-3 grid grid-cols-1 gap-2 text-[11px] sm:grid-cols-2">
                  <div className="rounded-xl border border-emerald-500/20 bg-emerald-500/5 p-2.5">
                    <div className="text-[10px] font-bold text-emerald-300">
                      {ar ? 'شروط التأهل والقبول' : 'Inclusion Criteria'}
                    </div>
                    <ul className="mt-1 space-y-1 text-slate-300">
                      {(ar ? strat.inclusionRulesAr : strat.inclusionRulesEn).map((r, i) => (
                        <li key={i}>• {r}</li>
                      ))}
                    </ul>
                  </div>
                  <div className="rounded-xl border border-rose-500/20 bg-rose-500/5 p-2.5">
                    <div className="text-[10px] font-bold text-rose-300">
                      {ar ? 'شروط الاستبعاد والخصم' : 'Exclusion / Risk Rules'}
                    </div>
                    <ul className="mt-1 space-y-1 text-slate-300">
                      {(ar ? strat.exclusionRulesAr : strat.exclusionRulesEn).map((r, i) => (
                        <li key={i}>• {r}</li>
                      ))}
                    </ul>
                  </div>
                </div>

                <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-slate-800 pt-2.5 text-[10px] text-slate-500">
                  <span className="font-mono">{strat.sourceFile}</span>
                  <button
                    type="button"
                    onClick={() => setExpandedHistory(expandedHistory === strat.id ? null : strat.id)}
                    className="inline-flex items-center gap-1 text-cyan-300 hover:underline"
                  >
                    <Clock className="h-3 w-3" />
                    {ar ? `سجل الإصدارات (${strat.versionHistory.length})` : `Version History (${strat.versionHistory.length})`}
                  </button>
                </div>

                {expandedHistory === strat.id && (
                  <div className="mt-2 space-y-1.5 rounded-xl border border-slate-800 bg-[#07101D] p-2.5 text-[10px]">
                    {strat.versionHistory.map((vh, idx) => (
                      <div key={idx} className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800/60 pb-1 last:border-b-0 last:pb-0">
                        <span className="inline-flex items-center gap-1 font-mono text-cyan-200">
                          <GitCommitHorizontal className="h-3 w-3" /> v{vh.version} ({vh.status})
                        </span>
                        <span className="text-slate-300">{vh.note}</span>
                        <span className="text-slate-500">
                          {vh.updatedBy} · {new Date(vh.updatedAt).toLocaleDateString()}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </article>
            ))}
          </div>
        </section>

        {/* Canonical Research & Code Evidence Catalog */}
        <section className="rounded-2xl border border-[#1B2942] bg-gradient-to-br from-[#10223A] to-[#0B1220] p-5">
          <div className="flex items-center gap-2">
            <SlidersHorizontal className="h-4 w-4 text-cyan-300" />
            <h2 className="text-xl font-black">{ar ? 'مكتبة الاستراتيجيات والأدوات الموثقة' : 'Verified Code Catalog & Research Library'}</h2>
          </div>
          <p className="mt-2 max-w-3xl text-xs leading-6 text-slate-400">
            {ar
              ? 'سجل وصفي موثق يميز بين استراتيجيات الدخول المنفذة والمحركات المركبة والفلاتر المساعدة والمرشحات البحثية.'
              : 'Canonical descriptive catalog distinguishing implemented entry strategies, composite engines, supporting filters, and research candidates.'}
          </p>
          <div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-4">
            {[
              [ar ? 'استراتيجيات دخول' : 'Entry strategies', IMPLEMENTED_STRATEGIES.filter((x) => x.kind === 'implemented_entry_strategy').length],
              [ar ? 'محركات مركبة' : 'Composite engines', IMPLEMENTED_STRATEGIES.filter((x) => x.kind === 'implemented_composite_engine').length],
              [ar ? 'أدوات مساعدة' : 'Supporting tools', SUPPORTING_CAPABILITIES.length],
              [ar ? 'مرشحات بحثية' : 'Research candidates', ALL_RESEARCH_CANDIDATES.length],
            ].map(([label, value]) => (
              <div key={String(label)} className="rounded-xl border border-slate-700 bg-[#07101D] p-3">
                <div className="text-[10px] text-slate-500">{label}</div>
                <div className="mt-1 text-2xl font-black">{value}</div>
              </div>
            ))}
          </div>
        </section>

        <section className="flex flex-wrap gap-2 rounded-xl border border-[#1B2942] bg-[#0B1220] p-3">
          <label className="relative min-w-[220px] flex-1">
            <Search className="absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={ar ? 'ابحث عن استراتيجية...' : 'Search strategies...'}
              className="w-full rounded-lg border border-slate-700 bg-[#07101D] py-2 ps-9 pe-3 text-xs"
            />
          </label>
          <select value={filter} onChange={(e) => setFilter(e.target.value as Filter)} className="rounded-lg border border-slate-700 bg-[#07101D] px-3 py-2 text-xs">
            <option value="all">{ar ? 'كل التصنيفات' : 'All categories'}</option>
            <option value="entry">{ar ? 'استراتيجيات دخول' : 'Entry strategies'}</option>
            <option value="composite">{ar ? 'محركات مركبة' : 'Composite engines'}</option>
            <option value="supporting">{ar ? 'أدوات مساعدة' : 'Supporting tools'}</option>
            <option value="research">{ar ? 'مرشحات بحثية' : 'Research candidates'}</option>
          </select>
          <button onClick={() => setEvidence((v) => !v)} className="rounded-lg border border-cyan-400/30 bg-cyan-400/10 px-3 py-2 text-xs text-cyan-200">
            {evidence ? (ar ? 'إخفاء الأدلة' : 'Hide evidence') : ar ? 'عرض الأدلة' : 'Show evidence'}
          </button>
        </section>

        <div className="text-xs text-slate-500">{ar ? 'العناصر المعروضة: ' + records.length : 'Records shown: ' + records.length}</div>
        <section className="grid grid-cols-1 gap-3 xl:grid-cols-2">
          {records.map((item) => (
            <article key={item.id} className="rounded-2xl border border-[#1B2942] bg-[#0B1220] p-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="font-bold">{ar ? item.nameAr : item.nameEn}</h3>
                    <span className="rounded border border-slate-700 px-2 py-1 font-mono text-[9px] text-slate-500">{item.id}</span>
                  </div>
                  <p className="mt-2 text-xs leading-6 text-slate-400">{ar ? item.descriptionAr : item.descriptionEn}</p>
                </div>
                <span className="rounded-lg bg-slate-800 px-2 py-1 text-[10px] text-cyan-200">{statusLabel(item.status)}</span>
              </div>
              <div className="mt-3 flex flex-wrap gap-3 text-[10px] text-slate-500">
                <span>{ar ? 'التصنيف' : 'Type'}: {item.kind}</span>
                <span>{ar ? 'الاختبار' : 'Backtest'}: {item.backtest}</span>
                {'runtimeStrategyId' in item && item.runtimeStrategyId ? <span>Runtime ID: {item.runtimeStrategyId}</span> : null}
              </div>
              {evidence ? (
                <div className="mt-3 border-t border-slate-800 pt-3">
                  <div className="text-[10px] font-bold text-cyan-200">{ar ? 'مصادر التحقق' : 'Source evidence'}</div>
                  {item.sourceFiles.length ? (
                    <ul className="mt-2 space-y-1">
                      {item.sourceFiles.map((file) => (
                        <li key={file} className="break-all font-mono text-[10px] text-slate-400">
                          {file}
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="mt-2 text-[10px] text-amber-300">
                      {ar ? 'لا يوجد تنفيذ مثبت؛ هذا مرشح بحثي فقط.' : 'No implementation verified; research candidate only.'}
                    </p>
                  )}
                  {item.sourceSymbols.length ? (
                    <p className="mt-2 break-words text-[10px] text-slate-500">{item.sourceSymbols.join(' · ')}</p>
                  ) : null}
                </div>
              ) : null}
            </article>
          ))}
        </section>

        <section className="space-y-3">
          <div>
            <h2 className="text-base font-black">{ar ? 'التوثيق الفني التفصيلي' : 'Detailed technical research'}</h2>
            <p className="mt-1 text-[10px] text-slate-500">
              {ar ? 'مواصفات موثقة من الكود مع روابط الملف ورقم السطر.' : 'Code-backed specifications with source file and line references.'}
            </p>
          </div>
          <div className="grid grid-cols-1 gap-2 xl:grid-cols-2">
            {strategyRegistry
              .filter((record) => {
                const q = query.trim().toLowerCase();
                return (
                  !q ||
                  [record.id, record.nameAr, record.nameEn, ...record.fields.map((field) => field.valueAr + ' ' + field.valueEn)]
                    .join(' ')
                    .toLowerCase()
                    .includes(q)
                );
              })
              .map((record) => (
                <article key={record.id} className="rounded-xl border border-[#1B2942] bg-[#0B1220] p-3">
                  <button
                    type="button"
                    onClick={() => setExpandedRecord(expandedRecord === record.id ? null : record.id)}
                    className="flex w-full flex-wrap items-center justify-between gap-2 text-start"
                  >
                    <span>
                      <b className="text-xs">{ar ? record.nameAr : record.nameEn}</b>
                      <span className="ms-2 text-[9px] text-slate-500">{record.kind}</span>
                    </span>
                    <span className="text-[10px] text-cyan-200">
                      {expandedRecord === record.id ? (ar ? 'إخفاء التفاصيل' : 'Hide details') : ar ? 'التفاصيل' : 'Details'}
                    </span>
                  </button>
                  <div className="mt-2 flex flex-wrap gap-3 text-[9px] text-slate-500">
                    <span>{ar ? 'التوثيق' : 'Documentation'}: {record.documentationStatus}</span>
                    <span>{ar ? 'الاختبار' : 'Backtest'}: {record.backtestStatus}</span>
                    <span>{ar ? 'مفعّلة افتراضياً' : 'Default enabled'}: {record.defaultEnabled === null ? '—' : record.defaultEnabled ? (ar ? 'نعم' : 'Yes') : ar ? 'لا' : 'No'}</span>
                  </div>
                  {expandedRecord === record.id ? (
                    <div className="mt-3 space-y-3 border-t border-slate-800 pt-3">
                      {record.fields.map((field) => (
                        <div key={field.key}>
                          <div className="text-[10px] font-bold text-cyan-200">{ar ? field.labelAr : field.labelEn}</div>
                          <p className="mt-1 text-[10px] leading-5 text-slate-300">{ar ? field.valueAr : field.valueEn}</p>
                          <div className="mt-1 space-y-1">
                            {field.evidence.map((ref, index) => (
                              <div key={field.key + index} className="break-all font-mono text-[9px] text-slate-600">
                                {ref.file}:{ref.line} — {ref.symbol}
                              </div>
                            ))}
                          </div>
                        </div>
                      ))}
                    </div>
                  ) : null}
                </article>
              ))}
          </div>
        </section>

        <section className="grid grid-cols-1 gap-3 md:grid-cols-2">
          <article className="rounded-xl border border-[#1B2942] bg-[#0B1220] p-4">
            <h3 className="font-bold">{ar ? 'نماذج بحثية' : 'Research models'}</h3>
            <p className="mt-2 text-xs text-slate-400">{RESEARCH_MODELS.map((x) => x.nameEn).join(' · ')}</p>
          </article>
          <article className="rounded-xl border border-[#1B2942] bg-[#0B1220] p-4">
            <h3 className="font-bold">{ar ? 'طرق إدارة المركز' : 'Position-management methods'}</h3>
            <p className="mt-2 text-xs text-slate-400">{EXECUTION_METHODS.map((x) => x.nameEn).join(' · ')}</p>
          </article>
        </section>
      </main>
    </div>
  );
};
