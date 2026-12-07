import React from 'react';
import { ArrowLeft, LogOut, Newspaper } from 'lucide-react';
import { AdminMarketsAndSignalsView } from '../../components/platform/AdminMarketsAndSignalsView.tsx';
import type { Language } from '../../i18n.ts';

interface Props {
  lang: Language;
  onNavigate: (path: string) => void;
  onLogout: () => void;
}

export const ProContentPage: React.FC<Props> = ({ lang, onNavigate, onLogout }) => {
  const ar = lang === 'ar';
  return (
    <div dir={ar ? 'rtl' : 'ltr'} className="min-h-screen bg-[#060A13] text-slate-100">
      <header className="sticky top-0 z-20 flex flex-wrap items-center justify-between gap-3 border-b border-[#1B2942] bg-[#080E1A]/95 px-4 py-3 backdrop-blur">
        <div className="flex items-center gap-3"><div className="rounded-xl border border-cyan-400/20 bg-cyan-400/10 p-2 text-cyan-200"><Newspaper className="h-5 w-5"/></div><div><h1 className="font-black">ScalpingDZ <span className="text-cyan-300">Pro</span></h1><p className="text-[10px] text-slate-500">{ar ? 'الأسواق ومحتوى الأعضاء' : 'Markets & member content'}</p></div></div>
        <div className="flex flex-wrap gap-2"><button onClick={() => onNavigate('/pro/system')} className="rounded-lg border border-slate-700 px-3 py-2 text-xs">{ar ? 'مركز النظام' : 'System center'}</button><button onClick={() => onNavigate('/pro')} className="rounded-lg border border-slate-700 px-3 py-2 text-xs"><ArrowLeft className="inline h-3 w-3"/> {ar ? 'لوحة القيادة' : 'Command Center'}</button><button onClick={onLogout} aria-label={ar ? 'تسجيل الخروج' : 'Sign out'} className="rounded-lg border border-slate-700 p-2"><LogOut className="h-4 w-4"/></button></div>
      </header>
      <main className="mx-auto max-w-[1700px] space-y-5 p-3 sm:p-5 lg:p-7">
        <section className="rounded-3xl border border-cyan-400/15 bg-gradient-to-br from-[#10243B] via-[#0B1628] to-[#0B1220] p-5">
          <div className="text-[10px] font-bold tracking-wide text-cyan-200">{ar ? 'الباب الرابع · المحتوى والأسواق' : 'SECTION 04 · CONTENT & MARKETS'}</div>
          <h2 className="mt-2 text-2xl font-black">{ar ? 'مركز الأسواق والإشارات' : 'Markets & signals center'}</h2>
          <p className="mt-2 max-w-4xl text-xs leading-6 text-slate-400">{ar ? 'مراجعة الأسواق وسجل الإشارات وحالات ظهورها للأعضاء. جميع إجراءات الإضافة والنشر والإخفاء والأرشفة وتعديل صلاحيات العرض معطلة في هذا العرض.' : 'Review markets, signal history and member visibility. Adding, publishing, hiding, archiving and visibility-permission edits are disabled in this view.'}</p>
        </section>
        <section className="rounded-2xl border border-[#1B2942] bg-[#0B1220] p-2 sm:p-4">
          <AdminMarketsAndSignalsView lang={lang} initialTab="signals" readOnly/>
        </section>
      </main>
    </div>
  );
};
