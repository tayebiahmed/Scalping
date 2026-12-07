import React from 'react';
import { ArrowLeft, BrainCircuit, LogOut } from 'lucide-react';
import { QuantIntelligenceView } from '../../components/QuantIntelligenceView.tsx';
import type {
  BtcRegimeSnapshot, Language, PaperPortfolioState, PreExplosionWeights,
  TrackedSignalRecord, UnifiedScanResult,
} from '../../engine/types.ts';

interface Props {
  lang: Language;
  results: UnifiedScanResult[];
  trackedSignals: TrackedSignalRecord[];
  paperPortfolio: PaperPortfolioState;
  btcRegime: BtcRegimeSnapshot | null;
  availableSymbols: string[];
  initialSymbol: string;
  preExplosionWeights?: PreExplosionWeights;
  onToggleLang: () => void;
  onOpenChart: (symbol: string, timeframe?: '1m'|'3m'|'5m'|'15m'|'30m'|'1h'|'2h'|'4h'|'6h'|'12h'|'1d') => void;
  onInspectSignal: (symbol: string) => void;
  onRefreshGlobalData: () => Promise<void> | void;
  onNavigate: (path: string) => void;
  onLogout: () => void;
}

export const ProQuantResearchPage: React.FC<Props> = ({
  lang, results, trackedSignals, paperPortfolio, btcRegime, availableSymbols,
  initialSymbol, preExplosionWeights, onToggleLang, onOpenChart, onInspectSignal,
  onRefreshGlobalData, onNavigate, onLogout,
}) => {
  const ar = lang === 'ar';
  return (
    <div dir={ar ? 'rtl' : 'ltr'} className="min-h-screen bg-[#060A13] text-slate-100">
      <header className="sticky top-0 z-20 flex flex-wrap items-center justify-between gap-3 border-b border-[#1B2942] bg-[#080E1A]/95 px-4 py-3 backdrop-blur">
        <div className="flex items-center gap-3"><div className="rounded-xl border border-cyan-400/20 bg-cyan-400/10 p-2 text-cyan-200"><BrainCircuit className="h-5 w-5"/></div><div><h1 className="font-black">ScalpingDZ <span className="text-cyan-300">Pro</span></h1><p className="text-[10px] text-slate-500">{ar ? 'مركز الذكاء الكمي والبحث' : 'Quant intelligence & research'}</p></div></div>
        <div className="flex flex-wrap gap-2"><button onClick={() => onNavigate('/pro/strategies')} className="rounded-lg border border-slate-700 px-3 py-2 text-xs">{ar ? 'مكتبة الاستراتيجيات' : 'Strategy library'}</button><button onClick={() => onNavigate('/pro')} className="rounded-lg border border-slate-700 px-3 py-2 text-xs"><ArrowLeft className="inline h-3 w-3"/> {ar ? 'لوحة القيادة' : 'Command Center'}</button><button onClick={onLogout} aria-label={ar ? 'تسجيل الخروج' : 'Sign out'} className="rounded-lg border border-slate-700 p-2"><LogOut className="h-4 w-4"/></button></div>
      </header>
      <main className="mx-auto max-w-[1700px] space-y-4 p-3 sm:p-5 lg:p-7">
        <section className="rounded-3xl border border-cyan-400/15 bg-gradient-to-br from-[#10243B] via-[#0B1628] to-[#0B1220] p-5">
          <div className="text-[10px] font-bold tracking-wide text-cyan-200">{ar ? 'الباب الثاني · البحث الكمي' : 'SECTION 02 · QUANT RESEARCH'}</div>
          <h2 className="mt-2 text-2xl font-black">{ar ? 'مركز التحليل الكمي' : 'Quant research workspace'}</h2>
          <p className="mt-2 text-xs leading-6 text-slate-400">{ar ? 'يعرض سجلات الأداء والفرضيات ونتائج المحاكاة. تم تعطيل تطبيق الأوزان التكيفية، وتحوّلت تسميات المخرجات إلى لغة بحثية غير توصوية.' : 'Displays performance records, hypotheses and simulation results. Adaptive weight application is disabled, and output labels are presented as non-advisory research language.'}</p>
        </section>
        <section className="rounded-2xl border border-[#1B2942] bg-[#0B1220] p-2 sm:p-4">
          <QuantIntelligenceView
            results={results}
            trackedSignals={trackedSignals}
            paperPortfolio={paperPortfolio}
            btcRegime={btcRegime}
            availableSymbols={availableSymbols}
            initialSymbol={initialSymbol}
            preExplosionWeights={preExplosionWeights}
            lang={lang}
            onToggleLang={onToggleLang}
            onOpenChart={onOpenChart}
            onInspectSignal={onInspectSignal}
            onRefreshGlobalData={onRefreshGlobalData}
            readOnly
            researchOnly
          />
        </section>
      </main>
    </div>
  );
};
