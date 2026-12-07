import React from 'react';
import {
  ArrowLeft, Bell, BookOpen, ExternalLink, LogOut,
  Settings2, ShieldCheck, Users,
} from 'lucide-react';
import { AlertsAndTelegramView } from '../../components/AlertsAndTelegramView.tsx';
import { SettingsAndHealthView } from '../../components/SettingsAndHealthView.tsx';
import type { BinanceSpotStatus } from '../../components/PaperPortfolioView.tsx';
import type { TrainingParameterSuggestion } from '../../engine/trainingTypes.ts';
import type {
  AlertLogEntry, ConnectionDiagnostics, Language, PaperPortfolioConfig, ScannerSettings, SignalHistoryEntry,
} from '../../engine/types.ts';

interface Props {
  lang: Language;
  settings: ScannerSettings;
  diagnostics: ConnectionDiagnostics | null;
  alerts: AlertLogEntry[];
  signalHistory: SignalHistoryEntry[];
  availableSymbols: string[];
  soundEnabled: boolean;
  binanceSpotStatus: BinanceSpotStatus | null;
  paperConfig: PaperPortfolioConfig;
  pendingTrainingProposal: TrainingParameterSuggestion | null;
  onClearPendingTrainingProposal: () => void;
  onToggleScheduler: (pause: boolean) => Promise<void>;
  onRefreshDiagnostics: () => Promise<void>;
  onUpdatePaperConfig: (patch: Partial<PaperPortfolioConfig>) => Promise<{ ok: boolean; error?: string } | void>;
  onRefreshBinanceStatus: (forceRefresh?: boolean) => Promise<void>;
  onUpdateSettings: (patch: Partial<ScannerSettings>) => Promise<void>;
  onResetSettings: (preserveTelegramConnection?: boolean) => Promise<ScannerSettings>;
  onRefreshAlerts: () => Promise<void>;
  onClearAlerts: () => Promise<void>;
  onToggleSound: (enabled: boolean) => void;
  onNavigate: (path: string) => void;
  onLogout: () => void;
}

export const ProSystemPage: React.FC<Props> = ({
  lang, settings, diagnostics, alerts, signalHistory, availableSymbols,
  soundEnabled, binanceSpotStatus, paperConfig, pendingTrainingProposal,
  onClearPendingTrainingProposal, onToggleScheduler, onRefreshDiagnostics,
  onUpdatePaperConfig, onRefreshBinanceStatus, onUpdateSettings, onResetSettings,
  onRefreshAlerts, onClearAlerts, onToggleSound, onNavigate, onLogout,
}) => {
  const ar = lang === 'ar';
  const adminLinks = [
    { path: '/admin/users', label: ar ? 'إدارة الأعضاء' : 'Member management', icon: Users, detail: ar ? 'الحسابات والمجموعات والصلاحيات' : 'Accounts, groups and access' },
    { path: '/admin/markets', label: ar ? 'الأسواق والإشارات' : 'Markets & signals', icon: Bell, detail: ar ? 'إدارة محتوى الإشارات المنشورة' : 'Published signal content management' },
    { path: '/admin/member-page', label: ar ? 'صفحة الأعضاء' : 'Member portal editor', icon: BookOpen, detail: ar ? 'تنظيم واجهة الأعضاء' : 'Configure the member-facing portal' },
    { path: '/admin/settings', label: ar ? 'إعدادات المنصة' : 'Platform settings', icon: Settings2, detail: ar ? 'إعدادات الإدارة والتشغيل' : 'Administrative and platform settings' },
  ];
  return (
    <div dir={ar ? 'rtl' : 'ltr'} className="min-h-screen bg-[#060A13] text-slate-100">
      <header className="sticky top-0 z-20 flex flex-wrap items-center justify-between gap-3 border-b border-[#1B2942] bg-[#080E1A]/95 px-4 py-3 backdrop-blur">
        <div className="flex items-center gap-3"><div className="rounded-xl border border-cyan-400/20 bg-cyan-400/10 p-2 text-cyan-200"><ShieldCheck className="h-5 w-5"/></div><div><h1 className="font-black">ScalpingDZ <span className="text-cyan-300">Pro</span></h1><p className="text-[10px] text-slate-500">{ar ? 'التنبيهات والنظام وإدارة المنصة' : 'Alerts, system & platform administration'}</p></div></div>
        <div className="flex flex-wrap gap-2"><button onClick={() => onNavigate('/pro')} className="rounded-lg border border-slate-700 px-3 py-2 text-xs"><ArrowLeft className="inline h-3 w-3"/> {ar ? 'لوحة القيادة' : 'Command Center'}</button><button onClick={() => onNavigate('/pro/opportunities')} className="rounded-lg border border-slate-700 px-3 py-2 text-xs">{ar ? 'ذكاء الفرص' : 'Opportunity Intel'}</button><button onClick={() => onNavigate('/pro/engines')} className="rounded-lg border border-slate-700 px-3 py-2 text-xs">{ar ? 'محركات السوق' : 'Market Engines'}</button><button onClick={onLogout} aria-label={ar ? 'تسجيل الخروج' : 'Sign out'} className="rounded-lg border border-slate-700 p-2"><LogOut className="h-4 w-4"/></button></div>
      </header>
      <main className="mx-auto max-w-[1650px] space-y-5 p-4 sm:p-6">
        <section className="rounded-3xl border border-cyan-400/15 bg-gradient-to-br from-[#10243B] via-[#0B1628] to-[#0B1220] p-5">
          <div className="text-[10px] font-bold tracking-wide text-cyan-200">{ar ? 'الباب الرابع · التنبيهات والنظام' : 'SECTION 04 · ALERTS & SYSTEM'}</div>
          <h2 className="mt-2 text-2xl font-black">{ar ? 'مركز الاتصالات وإدارة المنصة' : 'Communications & platform center'}</h2>
          <p className="mt-2 max-w-4xl text-xs leading-6 text-slate-400">{ar ? 'عرض حالة التنبيهات وسجل تيليغرام والاتصال. إعدادات البوت والمفاتيح والإجراءات الإدارية تبقى محمية داخل لوحة الإدارة الأصلية.' : 'View alert status, Telegram delivery history and connectivity. Bot credentials and sensitive administration actions remain protected in the existing admin console.'}</p>
        </section>
        <section className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
          <article className="rounded-xl border border-[#1B2942] bg-[#0B1220] p-4"><div className="text-[10px] text-slate-500">{ar ? 'التنبيهات الحالية' : 'Current alerts'}</div><div className="mt-2 text-2xl font-black">{alerts.length}</div></article>
          <article className="rounded-xl border border-[#1B2942] bg-[#0B1220] p-4"><div className="text-[10px] text-slate-500">{ar ? 'سجل تيليغرام والإرسال' : 'Telegram delivery history'}</div><div className="mt-2 text-2xl font-black">{signalHistory.length}</div></article>
          <article className="rounded-xl border border-[#1B2942] bg-[#0B1220] p-4"><div className="text-[10px] text-slate-500">{ar ? 'اتصال البوت' : 'Bot connection'}</div><div className="mt-2 text-sm font-bold text-cyan-200">{settings.telegram.enabled ? (ar ? 'مفعّل حسب الإعداد' : 'Enabled in settings') : (ar ? 'غير مفعّل' : 'Disabled')}</div></article>
          <article className="rounded-xl border border-[#1B2942] bg-[#0B1220] p-4"><div className="text-[10px] text-slate-500">{ar ? 'تشخيص الاتصال' : 'Connection diagnostics'}</div><div className="mt-2 text-sm font-bold text-cyan-200">{diagnostics ? (ar ? 'بيانات متاحة' : 'Available') : (ar ? 'غير متاح' : 'Unavailable')}</div></article>
        </section>
        <section className="rounded-2xl border border-[#1B2942] bg-[#0B1220] p-3 sm:p-5">
          <div className="mb-3 flex items-center gap-2 text-xs font-bold text-cyan-200"><Bell className="h-4 w-4"/>{ar ? 'التنبيهات وسجل تيليغرام' : 'Alerts & Telegram history'}</div>
          <AlertsAndTelegramView
            settings={settings}
            diagnostics={diagnostics}
            alerts={alerts}
            signalHistory={signalHistory}
            availableSymbols={availableSymbols}
            lang={lang}
            readOnly
            onUpdateSettings={onUpdateSettings}
            onResetSettings={onResetSettings}
            onRefreshAlerts={onRefreshAlerts}
            onClearAlerts={onClearAlerts}
            soundEnabled={soundEnabled}
            onToggleSound={onToggleSound}
          />
        </section>
        <section className="rounded-2xl border border-[#1B2942] bg-[#0B1220] p-3 sm:p-5">
          <div className="mb-3 flex items-center gap-2 text-xs font-bold text-cyan-200"><Settings2 className="h-4 w-4"/>{ar ? 'صحة النظام وإعدادات الماسح' : 'System health & scanner configuration'}</div>
          <SettingsAndHealthView
            settings={settings}
            diagnostics={diagnostics}
            binanceSpotStatus={binanceSpotStatus}
            paperConfig={paperConfig}
            lang={lang}
            readOnly
            pendingTrainingProposal={pendingTrainingProposal}
            onClearPendingTrainingProposal={onClearPendingTrainingProposal}
            onUpdateSettings={onUpdateSettings}
            onResetSettings={onResetSettings}
            onToggleScheduler={onToggleScheduler}
            onRefreshDiagnostics={onRefreshDiagnostics}
            onUpdatePaperConfig={onUpdatePaperConfig}
            onRefreshBinanceStatus={onRefreshBinanceStatus}
          />
        </section>
        <section className="space-y-3">
          <div><h3 className="text-sm font-black">{ar ? 'إدارة المنصة' : 'Platform administration'}</h3><p className="mt-1 text-[10px] text-slate-500">{ar ? 'روابط مباشرة إلى وحدات الإدارة الأصلية؛ لم ننسخ صلاحياتها أو قواعدها داخل Pro.' : 'Direct links to the existing administration modules; their permissions and rules are not duplicated inside Pro.'}</p></div>
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-4">
            {adminLinks.map(item => { const Icon = item.icon; return <button key={item.path} onClick={() => onNavigate(item.path)} className="group rounded-2xl border border-[#1B2942] bg-[#0B1220] p-4 text-start transition hover:border-cyan-400/30 hover:bg-[#0E1A2B]"><div className="flex items-center justify-between"><span className="rounded-xl border border-cyan-400/20 bg-cyan-400/10 p-2 text-cyan-200"><Icon className="h-4 w-4"/></span><ExternalLink className="h-3.5 w-3.5 text-slate-600 group-hover:text-cyan-200"/></div><h4 className="mt-3 text-sm font-bold">{item.label}</h4><p className="mt-1 text-[10px] leading-5 text-slate-500">{item.detail}</p></button>; })}
          </div>
        </section>
      </main>
    </div>
  );
};
