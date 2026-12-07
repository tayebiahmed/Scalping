import React, { useMemo } from 'react';
import {
  Activity, AlertTriangle, ArrowLeft, CheckCircle2, GitBranch,
  LogOut, ShieldCheck, Signal, Sparkles,
} from 'lucide-react';
import type { Language, TrackedSignalRecord, UnifiedScanResult } from '../../engine/types.ts';
import { getProSignalEventKey } from '../domain/signalContract.ts';
import { trackedSignalsToProEvents } from '../domain/trackedSignalAdapter.ts';

interface Props {
  lang: Language;
  results: UnifiedScanResult[];
  trackedSignals: TrackedSignalRecord[];
  onNavigate: (path: string) => void;
  onLogout: () => void;
}

const strategyLabel = (vote: UnifiedScanResult['ignition']['strategyVotes'][number], ar: boolean) =>
  ar ? vote.labelAr : vote.labelEn;

export const ProSignalResearchPage: React.FC<Props> = ({
  lang, results, trackedSignals, onNavigate, onLogout,
}) => {
  const ar = lang === 'ar';
  const events = useMemo(() => trackedSignalsToProEvents(trackedSignals), [trackedSignals]);
  const ranked = useMemo(() => [...results].sort((a, b) => {
    const aligned = (b.ignition?.strategyVotes ?? []).filter(v => v.aligned).length
      - (a.ignition?.strategyVotes ?? []).filter(v => v.aligned).length;
    return aligned || b.totalScore - a.totalScore;
  }), [results]);
  const multiAgreement = results.filter(item => (item.ignition?.strategyVotes ?? []).filter(v => v.aligned).length > 1).length;
  const conflicts = results.filter(item => {
    const votes = item.ignition?.strategyVotes ?? [];
    return votes.some(v => v.aligned) && votes.some(v => !v.aligned);
  }).length;
  const metric = (label: string, value: string | number, icon: React.ReactNode) => (
    <article className="rounded-2xl border border-[#1B2942] bg-[#0B1220] p-4">
      <div className="flex items-center gap-2 text-[10px] text-slate-400">{icon}{label}</div>
      <div className="mt-2 text-2xl font-black text-white">{value}</div>
    </article>
  );
  return (
    <div dir={ar ? 'rtl' : 'ltr'} className="min-h-screen bg-[#060A13] text-slate-100">
      <header className="sticky top-0 z-20 flex flex-wrap items-center justify-between gap-3 border-b border-[#1B2942] bg-[#080E1A]/95 px-4 py-3 backdrop-blur">
        <div className="flex items-center gap-3">
          <div className="rounded-xl border border-cyan-400/20 bg-cyan-400/10 p-2 text-cyan-200"><GitBranch className="h-5 w-5"/></div>
          <div><h1 className="font-black">ScalpingDZ <span className="text-cyan-300">Pro</span></h1><p className="text-[10px] text-slate-500">{ar ? 'مختبر توافق الإشارات وتحليل الاستراتيجيات' : 'Signal confluence & strategy research'}</p></div>
        </div>
        <div className="flex flex-wrap gap-2">
          <button onClick={() => onNavigate('/pro')} className="rounded-lg border border-slate-700 px-3 py-2 text-xs"><ArrowLeft className="inline h-3 w-3"/> {ar ? 'لوحة القيادة' : 'Command Center'}</button>
          <button onClick={() => onNavigate('/pro/strategies')} className="rounded-lg border border-slate-700 px-3 py-2 text-xs">{ar ? 'مكتبة الاستراتيجيات' : 'Strategy library'}</button><button onClick={() => onNavigate('/pro/intelligence')} className="rounded-lg border border-cyan-400/30 bg-cyan-400/10 px-3 py-2 text-xs text-cyan-200">{ar ? 'التحليل الفني' : 'Trade Intelligence'}</button><button onClick={() => onNavigate('/pro/performance')} className="rounded-lg border border-cyan-400/30 bg-cyan-400/10 px-3 py-2 text-xs text-cyan-200">{ar ? 'الأداء والتدريب' : 'Performance & Training'}</button><button onClick={() => onNavigate('/pro/opportunities')} className="rounded-lg border border-cyan-400/30 bg-cyan-400/10 px-3 py-2 text-xs text-cyan-200">{ar ? 'ذكاء الفرص' : 'Opportunity Intel'}</button><button onClick={() => onNavigate('/pro/engines')} className="rounded-lg border border-cyan-400/30 bg-cyan-400/10 px-3 py-2 text-xs text-cyan-200">{ar ? 'محركات السوق' : 'Market Engines'}</button><button onClick={() => onNavigate('/pro/strategy-intelligence')} className="rounded-lg border border-cyan-400/30 bg-cyan-400/10 px-3 py-2 text-xs text-cyan-200">{ar ? 'ذكاء الاستراتيجيات' : 'Strategy Intelligence'}</button><button onClick={() => onNavigate('/pro/system')} className="rounded-lg border border-cyan-400/30 bg-cyan-400/10 px-3 py-2 text-xs text-cyan-200">{ar ? 'التنبيهات والنظام' : 'Alerts & System'}</button>
          <button onClick={onLogout} aria-label={ar ? 'تسجيل الخروج' : 'Sign out'} className="rounded-lg border border-slate-700 p-2"><LogOut className="h-4 w-4"/></button>
        </div>
      </header>
      <main className="mx-auto max-w-[1600px] space-y-5 p-4 sm:p-6">
        <section className="rounded-3xl border border-cyan-400/15 bg-gradient-to-br from-[#10243B] via-[#0B1628] to-[#0B1220] p-5 sm:p-7">
          <div className="flex items-center gap-2 text-cyan-200"><Sparkles className="h-5 w-5"/><span className="text-xs font-bold">{ar ? 'طبقة البحث والتحليل' : 'Research & intelligence layer'}</span></div>
          <h2 className="mt-3 text-2xl font-black">{ar ? 'فهم توافق الاستراتيجيات قبل اعتماد أي منهج' : 'Understand strategy confluence before evaluating a methodology'}</h2>
          <p className="mt-2 max-w-4xl text-xs leading-6 text-slate-400">{ar ? 'هذه الصفحة تقرأ لقطة الماسح وسجل الإشارات الحاليين فقط. تعرض الأصوات المؤيدة والمخالفة كما أنتجتها المحركات، ولا تنشئ إشارات أو تشغّل ماسحاً أو تنفذ أوامر.' : 'This page reads only the existing scanner snapshot and tracked-signal records. It displays aligned and conflicting engine votes without generating signals, starting another scanner, or submitting orders.'}</p>
        </section>
        <section className="grid grid-cols-2 gap-3 xl:grid-cols-4">
          {metric(ar ? 'الرموز في اللقطة' : 'Symbols in snapshot', results.length, <Activity className="h-4 w-4 text-cyan-300"/>)}
          {metric(ar ? 'تعدد الأصوات المؤيدة' : 'Multiple aligned votes', multiAgreement, <CheckCircle2 className="h-4 w-4 text-emerald-300"/>)}
          {metric(ar ? 'وجود تعارض بين الأصوات' : 'Mixed vote conflicts', conflicts, <AlertTriangle className="h-4 w-4 text-amber-300"/>)}
          {metric(ar ? 'أحداث سجل موثقة' : 'Validated history events', events.length, <ShieldCheck className="h-4 w-4 text-cyan-300"/>)}
        </section>
        <section className="rounded-2xl border border-amber-400/20 bg-amber-400/5 p-4">
          <div className="flex items-center gap-2 text-xs font-bold text-amber-200"><AlertTriangle className="h-4 w-4"/>{ar ? 'تنبيه منهجي مهم' : 'Important methodology note'}</div>
          <p className="mt-2 text-xs leading-6 text-amber-100/80">{ar ? 'توافق عدة استراتيجيات لا يعني بالضرورة وجود أدلة مستقلة؛ فقد تعتمد على مؤشرات أو بيانات مشتركة. لذلك نعرض عدد الأصوات والتعارضات دون تحويلها إلى احتمال نجاح أو توصية.' : 'Several strategies agreeing does not necessarily mean independent evidence; they may share indicators or source data. We therefore show vote counts and conflicts without converting them into success probabilities or recommendations.'}</p>
        </section>
        <section className="space-y-3">
          <div><h3 className="text-sm font-black">{ar ? 'خريطة توافق المحركات' : 'Engine confluence map'}</h3><p className="mt-1 text-[10px] text-slate-500">{ar ? 'مرتبة حسب عدد الأصوات المؤيدة ثم الدرجة الأصلية للمحرك؛ للبحث فقط.' : 'Sorted by aligned vote count, then the original engine score; research display only.'}</p></div>
          <div className="grid grid-cols-1 gap-3 xl:grid-cols-2">
            {ranked.slice(0, 24).map(item => {
              const votes = item.ignition?.strategyVotes ?? [];
              const aligned = votes.filter(v => v.aligned);
              const opposed = votes.filter(v => !v.aligned);
              return <article key={item.symbol} className="rounded-2xl border border-[#1B2942] bg-[#0B1220] p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div><h4 className="font-mono text-base font-black text-white">{item.symbol}</h4><p className="mt-1 text-[10px] text-slate-500">{ar ? 'درجة المحرك الأصلية' : 'Original engine score'}: <b className="text-cyan-200">{item.totalScore}</b></p></div>
                  <div className="flex gap-2 text-[10px]"><span className="rounded-lg bg-emerald-400/10 px-2 py-1 text-emerald-200">{ar ? 'مؤيد' : 'Aligned'} {aligned.length}</span><span className="rounded-lg bg-rose-400/10 px-2 py-1 text-rose-200">{ar ? 'مخالف' : 'Conflicting'} {opposed.length}</span></div>
                </div>
                <div className="mt-3 flex flex-wrap gap-2">
                  {votes.map(vote => <span key={vote.id} className={'rounded-lg border px-2 py-1 text-[10px] ' + (vote.aligned ? 'border-emerald-400/20 bg-emerald-400/5 text-emerald-200' : 'border-rose-400/20 bg-rose-400/5 text-rose-200')}>{vote.aligned ? '✓ ' : '× '}{strategyLabel(vote, ar)} <b className="ms-1">{vote.score}</b></span>)}
                  {votes.length === 0 ? <span className="text-[10px] text-slate-500">{ar ? 'لا توجد أصوات استراتيجية في هذه اللقطة.' : 'No strategy votes in this snapshot.'}</span> : null}
                </div>
                <div className="mt-3 border-t border-slate-800 pt-3 text-[10px] leading-5 text-slate-400">{(ar ? item.ignition?.reasonsAr : item.ignition?.reasonsEn)?.slice(0, 3).join(' · ') || (ar ? 'لا توجد أسباب مسجلة.' : 'No recorded reasons.')}</div>
              </article>;
            })}
            {ranked.length === 0 ? <div className="rounded-xl border border-dashed border-slate-700 p-8 text-center text-xs text-slate-500">{ar ? 'لا توجد بيانات ماسح حالياً.' : 'No scanner snapshot is available.'}</div> : null}
          </div>
        </section>
        <section className="space-y-3">
          <div><h3 className="text-sm font-black">{ar ? 'أحداث سجل الإشارات الموحدة' : 'Normalized tracked-signal events'}</h3><p className="mt-1 text-[10px] text-slate-500">{ar ? 'معرّفات الأحداث مأخوذة من معرّفات السجل الأصلية، ولا تُنشأ من ترتيب الصفوف.' : 'Event identity is preserved from original record IDs and is never derived from row position.'}</p></div>
          <div className="overflow-x-auto rounded-xl border border-[#1B2942] bg-[#0B1220]">
            <table className="w-full min-w-[650px] text-start text-xs">
              <thead className="bg-[#07101D] text-[10px] text-slate-500"><tr><th className="p-3">{ar ? 'الرمز' : 'Symbol'}</th><th className="p-3">{ar ? 'المصدر' : 'Source'}</th><th className="p-3">{ar ? 'الاستراتيجية' : 'Strategy'}</th><th className="p-3">{ar ? 'الحالة الموحدة' : 'Normalized state'}</th><th className="p-3">{ar ? 'آخر رصد' : 'Last observed'}</th></tr></thead>
              <tbody>{events.slice().sort((a,b) => b.observedAt-a.observedAt).slice(0,20).map(event => <tr key={getProSignalEventKey(event)} className="border-t border-slate-800"><td className="p-3 font-mono font-bold text-white">{event.symbol}</td><td className="p-3 text-slate-400">{event.source.module}</td><td className="p-3 text-slate-300">{event.source.strategyIds.join(', ')}</td><td className="p-3 text-cyan-200">{event.state}</td><td className="p-3 text-slate-400">{new Date(event.observedAt).toLocaleString(ar ? 'ar-DZ' : 'en-US')}</td></tr>)}</tbody>
            </table>
            {events.length === 0 ? <div className="p-8 text-center text-xs text-slate-500">{ar ? 'لا توجد سجلات صالحة للتحويل حالياً.' : 'No valid records are available for normalization.'}</div> : null}
          </div>
        </section>
      </main>
    </div>
  );
};
