import React, { useState } from 'react';
import { ArrowLeft, LayoutTemplate, LogOut, Users } from 'lucide-react';
import { AdminMemberPageEditorView } from '../../components/platform/AdminMemberPageEditorView.tsx';
import { AdminUsersView } from '../../components/platform/AdminUsersView.tsx';
import type { PlatformUser } from '../../engine/platformTypes.ts';
import type { Language } from '../../i18n.ts';

type AdminTab = 'members' | 'portal';

interface Props {
  lang: Language;
  currentUser: PlatformUser;
  onToggleLang: () => void;
  onNavigate: (path: string) => void;
  onLogout: () => void;
}

export const ProMemberAdminPage: React.FC<Props> = ({
  lang, currentUser, onToggleLang, onNavigate, onLogout,
}) => {
  const ar = lang === 'ar';
  const [tab, setTab] = useState<AdminTab>('members');
  return (
    <div dir={ar ? 'rtl' : 'ltr'} className="min-h-screen bg-[#060A13] text-slate-100">
      <header className="sticky top-0 z-30 flex flex-wrap items-center justify-between gap-3 border-b border-[#1B2942] bg-[#080E1A]/95 px-4 py-3 backdrop-blur">
        <div className="flex items-center gap-3"><div className="rounded-xl border border-cyan-400/20 bg-cyan-400/10 p-2 text-cyan-200"><Users className="h-5 w-5"/></div><div><h1 className="font-black">ScalpingDZ <span className="text-cyan-300">Pro</span></h1><p className="text-[10px] text-slate-500">{ar ? 'إدارة الأعضاء وبوابة المنصة' : 'Members & platform portal administration'}</p></div></div>
        <div className="flex flex-wrap gap-2"><button onClick={() => onNavigate('/pro/system')} className="rounded-lg border border-slate-700 px-3 py-2 text-xs">{ar ? 'مركز النظام' : 'System center'}</button><button onClick={() => onNavigate('/pro')} className="rounded-lg border border-slate-700 px-3 py-2 text-xs"><ArrowLeft className="inline h-3 w-3"/> {ar ? 'لوحة القيادة' : 'Command Center'}</button><button onClick={onToggleLang} className="rounded-lg border border-slate-700 px-3 py-2 text-xs">{ar ? 'EN' : 'AR'}</button><button onClick={onLogout} aria-label={ar ? 'تسجيل الخروج' : 'Sign out'} className="rounded-lg border border-slate-700 p-2"><LogOut className="h-4 w-4"/></button></div>
      </header>
      <main className="mx-auto max-w-[1650px] space-y-5 p-3 sm:p-5 lg:p-7">
        <section className="rounded-3xl border border-cyan-400/15 bg-gradient-to-br from-[#10243B] via-[#0B1628] to-[#0B1220] p-5">
          <div className="text-[10px] font-bold tracking-wide text-cyan-200">{ar ? 'الباب الرابع · الإدارة' : 'SECTION 04 · ADMINISTRATION'}</div>
          <h2 className="mt-2 text-2xl font-black">{ar ? 'إدارة الأعضاء والبوابة' : 'Members & portal workspace'}</h2>
          <p className="mt-2 max-w-4xl text-xs leading-6 text-slate-400">{ar ? 'تجميع واجهتي إدارة الحسابات ومحرر بوابة الأعضاء في مكان واحد، مع إعادة استخدام خدمات الإدارة الأصلية وصلاحياتها.' : 'Groups account administration and the member-portal editor in one place while reusing the original admin services and permission checks.'}</p>
        </section>
        <nav className="flex flex-wrap gap-2 rounded-2xl border border-[#1B2942] bg-[#0B1220] p-2">
          <button onClick={() => setTab('members')} className={'inline-flex items-center gap-2 rounded-xl px-4 py-3 text-xs font-bold ' + (tab === 'members' ? 'border border-cyan-300/30 bg-cyan-300/10 text-cyan-100' : 'text-slate-400 hover:bg-slate-800/70')}><Users className="h-4 w-4"/>{ar ? 'إدارة الأعضاء والمجموعات' : 'Members & groups'}</button>
          <button onClick={() => setTab('portal')} className={'inline-flex items-center gap-2 rounded-xl px-4 py-3 text-xs font-bold ' + (tab === 'portal' ? 'border border-cyan-300/30 bg-cyan-300/10 text-cyan-100' : 'text-slate-400 hover:bg-slate-800/70')}><LayoutTemplate className="h-4 w-4"/>{ar ? 'محرر صفحة الأعضاء' : 'Member portal editor'}</button>
        </nav>
        <section className="min-w-0 rounded-2xl border border-[#1B2942] bg-[#0B1220] p-2 sm:p-4">
          {tab === 'members' ? <AdminUsersView lang={lang} currentUserId={currentUser.id}/> : null}
          {tab === 'portal' ? <AdminMemberPageEditorView lang={lang} onToggleLang={onToggleLang} user={currentUser}/> : null}
        </section>
      </main>
    </div>
  );
};
