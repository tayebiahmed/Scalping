import React from 'react';
import { ArrowLeft, Compass, LogOut, Radar } from 'lucide-react';
import { OpportunityIntelligenceView } from '../../components/OpportunityIntelligenceView.tsx';
import type { BtcRegimeSnapshot, Language, UnifiedScanResult } from '../../engine/types.ts';

interface Props {
  lang: Language;
  results: UnifiedScanResult[];
  progress: { running: boolean; scanned: number; total: number; lastCompletedAt: number | null; lastError: string | null };
  btcRegime: BtcRegimeSnapshot | null;
  watchlist: string[];
  onToggleWatchlist: (symbol: string) => void;
  onOpenChart: (symbol: string, timeframe?: '1m'|'3m'|'5m'|'15m'|'30m'|'1h'|'2h'|'4h'|'6h'|'12h'|'1d') => void;
  onNavigate: (path: string) => void;
  onLogout: () => void;
}

export const ProOpportunityPage: React.FC<Props> = ({
  lang, results, progress, btcRegime, watchlist, onToggleWatchlist, onOpenChart, onNavigate, onLogout,
}) => {
  const ar = lang === 'ar';
  return (
    <div dir={ar ? 'rtl' : 'ltr'} className="scalping-pro-page min-h-screen bg-[#060A13] text-slate-100">
      <header className="scalping-pro-header sticky top-0 z-20 flex flex-wrap items-center justify-between gap-3 border-b border-[#1B2942] bg-[#080E1A]/95 px-4 py-3 backdrop-blur">
        <div className="flex items-center gap-3"><div className="rounded-xl border border-cyan-400/20 bg-cyan-400/10 p-2 text-cyan-200"><Compass className="h-5 w-5"/></div><div><h1 className="font-black">ScalpingDZ <span className="text-cyan-300">Pro</span></h1><p className="text-[10px] text-slate-500">{ar ? 'ذكاء الفرص وتصنيف السوق' : 'Opportunity intelligence & market classification'}</p></div></div>
        <div className="flex flex-wrap gap-2"><button onClick={() => onNavigate('/pro')} className="rounded-lg border border-slate-700 px-3 py-2 text-xs"><ArrowLeft className="inline h-3 w-3"/> {ar ? 'لوحة القيادة' : 'Command Center'}</button><button onClick={() => onNavigate('/pro/research')} className="rounded-lg border border-slate-700 px-3 py-2 text-xs">{ar ? 'مختبر الإشارات' : 'Signal Research'}</button><button onClick={() => onNavigate('/pro/engines')} className="rounded-lg border border-slate-700 px-3 py-2 text-xs">{ar ? 'محركات السوق' : 'Market Engines'}</button><button onClick={onLogout} aria-label={ar ? 'تسجيل الخروج' : 'Sign out'} className="rounded-lg border border-slate-700 p-2"><LogOut className="h-4 w-4"/></button></div>
      </header>
      <main className="mx-auto max-w-[1700px] space-y-5 p-3 sm:p-5 lg:p-7">
        <section className="rounded-3xl border border-cyan-400/15 bg-gradient-to-br from-[#10243B] via-[#0B1628] to-[#0B1220] p-5">
          <div className="flex items-center gap-2 text-cyan-200"><Radar className="h-4 w-4"/><span className="text-[10px] font-bold tracking-wide">{ar ? 'الباب الأول · ذكاء الفرص' : 'SECTION 01 · OPPORTUNITY INTELLIGENCE'}</span></div>
          <h2 className="mt-2 text-2xl font-black">{ar ? 'مركز الفرص الموحد' : 'Unified opportunity intelligence'}</h2>
          <p className="mt-2 max-w-4xl text-xs leading-6 text-slate-400">{ar ? 'يعيد تنظيم نتائج المحركات الحالية في تصنيفات الفرص والسيولة والزخم، دون تشغيل ماسح جديد أو إنشاء أوامر محاكاة من هذه الصفحة.' : 'Reorganizes the current engine snapshot into opportunity, liquidity and momentum views without starting another scanner or creating paper orders from this page.'}</p>
        </section>
        <section className="rounded-2xl border border-[#1B2942] bg-[#0B1220] p-2 sm:p-4">
          <OpportunityIntelligenceView
            results={results}
            progress={progress}
            btcRegime={btcRegime}
            watchlist={watchlist}
            lang={lang}
            onRunScan={() => undefined}
            onStopScan={() => undefined}
            onOpenChart={onOpenChart}
            onToggleWatchlist={onToggleWatchlist}
            readOnly
          />
        </section>
        <p className="text-[10px] leading-5 text-slate-600">{ar ? 'الصفحة للعرض والبحث فقط. تحديث الماسح وإعدادات التشغيل تبقى في المحرك الأصلي؛ زر التداول الورقي غير متاح هنا.' : 'This page is for viewing and research only. Scanner execution and runtime settings remain with the original engine; paper-trade actions are unavailable here.'}</p>
      </main>
    </div>
  );
};
