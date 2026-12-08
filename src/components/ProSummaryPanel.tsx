import React, { useMemo } from 'react';
import { ArrowUpRight, BrainCircuit, ShieldAlert, Sparkles } from 'lucide-react';
import type { Language, UnifiedScanResult } from '../engine/types.ts';

interface ProSummaryPanelProps {
  results: UnifiedScanResult[];
  lang: Language;
  onOpenPro: () => void;
}

const price = (value: number) => value.toLocaleString('en-US', {
  maximumFractionDigits: value < 1 ? 8 : value < 100 ? 4 : 2,
});

export const ProSummaryPanel: React.FC<ProSummaryPanelProps> = ({
  results, lang, onOpenPro,
}) => {
  const ar = lang === 'ar';
  const top = useMemo(() => [...results]
    .filter((item) => item.ignition && Number.isFinite(item.totalScore))
    .sort((a, b) =>
      (b.ignition.score - a.ignition.score) ||
      (b.ignition.alignedStrategiesCount - a.ignition.alignedStrategiesCount) ||
      (b.totalScore - a.totalScore)
    )
    .slice(0, 3), [results]);

  const label = (item: UnifiedScanResult) =>
    ar ? item.ignition.stageAr : item.ignition.stageEn;

  return <section className="pro-summary-panel overflow-hidden rounded-2xl border border-emerald-300/20 bg-[linear-gradient(120deg,#0D1E2B_0%,#0A1422_58%,#101A2A_100%)] shadow-xl shadow-black/20">
    <div className="flex flex-wrap items-center justify-between gap-3 border-b border-emerald-200/10 px-4 py-4 sm:px-5">
      <div className="flex items-center gap-3">
        <span className="flex h-10 w-10 items-center justify-center rounded-xl border border-emerald-300/20 bg-emerald-300/[0.08] text-emerald-200"><BrainCircuit className="h-5 w-5" /></span>
        <div><div className="flex flex-wrap items-center gap-2"><h2 className="text-sm font-black text-white">{ar ? 'خلاصة ScalpingDZ Pro' : 'ScalpingDZ Pro Insights'}</h2><span className="rounded-full border border-emerald-300/20 bg-emerald-300/[0.07] px-2 py-0.5 text-[8px] font-bold tracking-wide text-emerald-200">PRO ANALYSIS</span></div><p className="mt-1 text-[10px] text-slate-400">{ar ? 'أهم نتائج التوافق والتحليل المتاحة من لقطة الماسح نفسها' : 'Top confluence findings from the same current scanner snapshot'}</p></div>
      </div>
      <button type="button" onClick={onOpenPro} className="inline-flex items-center gap-2 rounded-lg border border-emerald-300/25 bg-emerald-300/[0.08] px-3 py-2 text-[10px] font-bold text-emerald-100 transition hover:bg-emerald-300/[0.14]">
        {ar ? 'فتح مركز PRO' : 'Open PRO'} <ArrowUpRight className="h-3.5 w-3.5" />
      </button>
    </div>
    {top.length === 0 ? <div className="px-5 py-8 text-center text-xs text-slate-500">{ar ? 'لا توجد نتائج كافية لإعداد خلاصة PRO حالياً.' : 'There is not enough scanner data for a PRO summary yet.'}</div> : <div className="grid gap-3 p-3 sm:grid-cols-2 xl:grid-cols-3 sm:p-4">
      {top.map((item) => {
        const votes = item.ignition.strategyVotes || [];
        const aligned = votes.filter((vote) => vote.aligned).length;
        const conflicting = votes.length - aligned;
        const reason = (ar ? item.ignition.reasonsAr : item.ignition.reasonsEn)?.[0]
          || (ar ? item.appearanceReasonsAr : item.appearanceReasonsEn)?.[0]
          || (ar ? 'لا يوجد تفسير إضافي متاح.' : 'No additional explanation is available.');
        const warning = (ar ? item.ignition.warningsAr : item.ignition.warningsEn)?.[0]
          || (ar ? item.negativeFactorsAr : item.negativeFactorsEn)?.[0];
        return <article key={item.symbol} className="rounded-xl border border-[#263A50] bg-[#07111D]/85 p-3">
          <div className="flex items-start justify-between gap-2">
            <div><div className="font-mono text-sm font-black text-white">{item.symbol}</div><div className="mt-1 text-[9px] text-emerald-200">{label(item)}</div></div>
            <div className="text-end"><div className="font-mono text-lg font-black text-white">{Math.round(item.ignition.score)}</div><div className="text-[8px] text-slate-500">{ar ? 'توافق PRO' : 'PRO confluence'}</div></div>
          </div>
          <div className="mt-3 grid grid-cols-3 gap-2">
            <div className="rounded-lg bg-[#101D2C] p-2"><div className="text-[8px] text-slate-500">{ar ? 'درجة المحرك' : 'Engine'}</div><div className="mt-1 text-xs font-bold text-white">{Math.round(item.totalScore)}/100</div></div>
            <div className="rounded-lg bg-[#101D2C] p-2"><div className="text-[8px] text-slate-500">{ar ? 'متوافق' : 'Aligned'}</div><div className="mt-1 text-xs font-bold text-emerald-300">{aligned}</div></div>
            <div className="rounded-lg bg-[#101D2C] p-2"><div className="text-[8px] text-slate-500">{ar ? 'متعارض' : 'Conflicts'}</div><div className="mt-1 text-xs font-bold text-amber-300">{conflicting}</div></div>
          </div>
          <p className="mt-3 line-clamp-2 min-h-9 text-[10px] leading-5 text-slate-300">{reason}</p>
          {warning && <p className="mt-2 flex items-start gap-1.5 text-[9px] leading-4 text-amber-200/80"><ShieldAlert className="mt-0.5 h-3 w-3 shrink-0" />{warning}</p>}
          <div className="mt-3 flex items-center justify-between border-t border-slate-800 pt-2 text-[9px] text-slate-500"><span>{ar ? 'السعر المرصود' : 'Observed price'}</span><span className="font-mono text-slate-300">${price(item.price)}</span></div>
        </article>;
      })}
    </div>}
    <div className="flex items-start gap-2 border-t border-emerald-200/10 bg-black/10 px-4 py-3 text-[9px] leading-4 text-slate-500 sm:px-5"><Sparkles className="mt-0.5 h-3 w-3 shrink-0 text-emerald-300/70" />{ar ? 'هذه خلاصة تحليلية للعرض والمراجعة، وليست أمراً أو توصية بتنفيذ صفقة. تعتمد على نفس لقطة الماسح ولا تنشئ دورة فحص مستقلة.' : 'This is an informational research summary, not an instruction or recommendation to place a trade. It uses the same scanner snapshot and does not start a separate scan.'}</div>
  </section>;
};
