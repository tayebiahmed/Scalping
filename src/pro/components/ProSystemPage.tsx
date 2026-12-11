import React from 'react';
import {
  Activity,
  ArrowLeft,
  Bell,
  CheckCircle2,
  Database,
  ExternalLink,
  LogOut,
  Settings2,
  ShieldCheck,
  Users,
  XCircle,
} from 'lucide-react';
import { AlertsAndTelegramView } from '../../components/AlertsAndTelegramView.tsx';
import { SettingsAndHealthView } from '../../components/SettingsAndHealthView.tsx';
import type { BinanceSpotStatus } from '../../components/PaperPortfolioView.tsx';
import type { TrainingParameterSuggestion } from '../../engine/trainingTypes.ts';
import type {
  AlertLogEntry,
  ConnectionDiagnostics,
  Language,
  PaperPortfolioConfig,
  ScannerSettings,
  SignalHistoryEntry,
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
  lang,
  settings,
  diagnostics,
  alerts,
  signalHistory,
  availableSymbols,
  soundEnabled,
  binanceSpotStatus,
  paperConfig,
  pendingTrainingProposal,
  onClearPendingTrainingProposal,
  onToggleScheduler,
  onRefreshDiagnostics,
  onUpdatePaperConfig,
  onRefreshBinanceStatus,
  onUpdateSettings,
  onResetSettings,
  onRefreshAlerts,
  onClearAlerts,
  onToggleSound,
  onNavigate,
  onLogout,
}) => {
  const [aiProviders, setAiProviders] = React.useState<Array<{
    id: string;
    name: string;
    envName: string;
    configured: boolean;
    secretSource: 'server_environment';
  }>>([]);
  const [aiProvidersLoading, setAiProvidersLoading] = React.useState(true);
  const [aiProvidersError, setAiProvidersError] = React.useState('');

  React.useEffect(() => {
    let active = true;
    fetch('/api/admin/gemini/providers', {
      credentials: 'same-origin',
      headers: { 'X-Requested-With': 'XMLHttpRequest' },
    })
      .then(async (response) => {
        const data = await response.json();
        if (!response.ok || !data?.ok) throw new Error(data?.error || 'تعذر قراءة حالة مزودي الذكاء الاصطناعي');
        if (active) setAiProviders(Array.isArray(data.providers) ? data.providers : []);
      })
      .catch((error: unknown) => {
        if (active) setAiProvidersError(error instanceof Error ? error.message : 'تعذر الاتصال بالخادم');
      })
      .finally(() => {
        if (active) setAiProvidersLoading(false);
      });
    return () => { active = false; };
  }, []);

  const ar = lang === 'ar';
  const sentLogs = alerts.filter((a) => a.telegramSent);
  const failedLogs = alerts.filter((a) => !a.telegramSent && a.errorMessage);
  const adminLinks = [
    {
      path: '/pro/admin',
      label: ar ? 'إدارة الأعضاء والبوابة' : 'Members & portal admin',
      icon: Users,
      detail: ar ? 'الحسابات والمجموعات ومحرر صفحة الأعضاء' : 'Accounts, groups and member-page editor',
    },
    {
      path: '/pro/content',
      label: ar ? 'الأسواق والإشارات' : 'Markets & signals',
      icon: Bell,
      detail: ar ? 'مراجعة سجل الإشارات والأسواق' : 'Review signal history and markets',
    },
    {
      path: '/pro/strategies',
      label: ar ? 'سجل الاستراتيجيات الموحد' : 'Unified Strategy Registry',
      icon: Settings2,
      detail: ar ? 'إدارة الحالات ACTIVE/PAUSED والإصدارات' : 'Manage ACTIVE/PAUSED status & versions',
    },
    {
      path: '/pro/paper',
      label: ar ? 'التداول الورقي الآلي' : 'Paper Auto Trading',
      icon: Activity,
      detail: ar ? 'التشغيل والإيقاف ومراقبة المحفظة الافتراضية' : 'Pause/resume simulation & virtual wallet',
    },
  ];

  return (
    <div dir={ar ? 'rtl' : 'ltr'} className="min-h-screen bg-[#060A13] text-slate-100">
      <header className="sticky top-0 z-20 flex flex-wrap items-center justify-between gap-3 border-b border-[#1B2942] bg-[#080E1A]/95 px-4 py-3 backdrop-blur">
        <div className="flex items-center gap-3">
          <div className="rounded-xl border border-cyan-400/20 bg-cyan-400/10 p-2 text-cyan-200">
            <ShieldCheck className="h-5 w-5" />
          </div>
          <div>
            <h1 className="font-black">
              ScalpingDZ <span className="text-cyan-300">Pro</span>
            </h1>
            <p className="text-[10px] text-slate-500">
              {ar ? 'العمليات والنظام وصحة البث وسجل تيليغرام' : 'Operations, System Health & Telegram Delivery'}
            </p>
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          <button onClick={() => onNavigate('/pro')} className="rounded-lg border border-slate-700 px-3 py-2 text-xs">
            <ArrowLeft className="inline h-3 w-3" /> {ar ? 'لوحة القيادة' : 'Command Center'}
          </button>
          <button onClick={() => onNavigate('/pro/opportunities')} className="rounded-lg border border-slate-700 px-3 py-2 text-xs">
            {ar ? 'ذكاء الفرص' : 'Opportunity Intel'}
          </button>
          <button onClick={() => onNavigate('/pro/operations')} className="rounded-lg border border-slate-700 px-3 py-2 text-xs">
            {ar ? 'العمليات (قراءة فقط)' : 'Operations (Read-Only)'}
          </button>
          <button onClick={onLogout} aria-label={ar ? 'تسجيل الخروج' : 'Sign out'} className="rounded-lg border border-slate-700 p-2">
            <LogOut className="h-4 w-4" />
          </button>
        </div>
      </header>

      <main className="mx-auto max-w-[1650px] space-y-5 p-4 sm:p-6">
        <section className="rounded-3xl border border-cyan-400/15 bg-gradient-to-br from-[#10243B] via-[#0B1628] to-[#0B1220] p-5">
          <div className="text-[10px] font-bold tracking-wide text-cyan-200">
            {ar ? 'الباب السابع · العمليات والنظام والتنبيهات' : 'SECTION 07 · SYSTEM, HEALTH & TELEGRAM'}
          </div>
          <h2 className="mt-2 text-2xl font-black">{ar ? 'صحة النظام وبوت تيليغرام وإعدادات المنصة' : 'System Health, Telegram Logs & Platform Controls'}</h2>
          <p className="mt-2 max-w-4xl text-xs leading-6 text-slate-400">
            {ar
              ? 'يتابع حالة اتصال Binance REST/WebSocket وحدود الطلبات، وحالة توكن تيليغرام (الخادم فقط)، وسجل التسليم الفعلي.'
              : 'Monitors Binance REST/WebSocket health, rate-limit budget, server-only Telegram bot token policy, and delivery audit logs.'}
          </p>
        </section>

        <section className="rounded-2xl border border-cyan-400/20 bg-[#0B1220] p-4 sm:p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <div className="text-[10px] font-bold tracking-wider text-cyan-300">AI PROVIDER CONTROL</div>
              <h2 className="mt-1 text-lg font-black">{ar ? 'مركز مفاتيح ومزوّدي الذكاء الاصطناعي' : 'AI Providers & Secret Configuration'}</h2>
              <p className="mt-1 text-xs leading-5 text-slate-400">
                {ar
                  ? 'تُقرأ المفاتيح من متغيرات بيئة الخادم فقط. لا تُدخل المفاتيح هنا ولا تُعرض قيمها في الواجهة.'
                  : 'Keys are read from server environment variables only. Secret values are never entered or displayed here.'}
              </p>
            </div>
            <span className="rounded-full border border-emerald-400/20 bg-emerald-400/10 px-3 py-1 text-[10px] font-bold text-emerald-300">
              {ar ? 'أسرار الخادم فقط' : 'SERVER SECRETS ONLY'}
            </span>
          </div>
          {aiProvidersLoading ? (
            <p className="mt-4 text-xs text-slate-400">{ar ? 'جارٍ فحص الإعدادات…' : 'Checking configuration…'}</p>
          ) : aiProvidersError ? (
            <p role="status" className="mt-4 rounded-lg border border-rose-400/20 bg-rose-400/5 p-3 text-xs text-rose-200">{aiProvidersError}</p>
          ) : (
            <div className="mt-4 grid grid-cols-1 gap-2 sm:grid-cols-2 xl:grid-cols-3">
              {aiProviders.map((provider) => (
                <article key={provider.id} className="rounded-xl border border-[#23334D] bg-[#080F1C] p-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-bold text-slate-100">{provider.name}</span>
                    <span className={provider.configured
                      ? 'rounded-full bg-emerald-400/10 px-2 py-1 text-[10px] font-bold text-emerald-300'
                      : 'rounded-full bg-amber-400/10 px-2 py-1 text-[10px] font-bold text-amber-300'}>
                      {provider.configured ? (ar ? 'المفتاح مضبوط' : 'Configured') : (ar ? 'غير مضبوط' : 'Not configured')}
                    </span>
                  </div>
                  <div className="mt-2 font-mono text-[10px] text-slate-400">{provider.envName}</div>
                  <div className="mt-1 text-[10px] text-slate-500">{ar ? 'المصدر: متغيرات بيئة الخادم' : 'Source: server environment'}</div>
                </article>
              ))}
            </div>
          )}
          <p className="mt-3 text-[10px] leading-5 text-slate-500">
            {ar
              ? 'لإضافة مفتاح: افتح إعدادات Environment Variables في منصة الاستضافة، أضف اسم المتغير وقيمته، ثم أعد تشغيل/نشر الخدمة. لا ترسل المفتاح في المحادثات أو تحفظه في GitHub.'
              : 'To add a key, set the variable in your hosting provider’s Environment Variables, then restart/redeploy. Never paste secrets into chat or commit them to GitHub.'}
          </p>
        </section>

        {/* System Health & Telegram Telemetry Summary */}
        <section className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-5">
          <article className="rounded-xl border border-[#1B2942] bg-[#0B1220] p-4">
            <div className="text-[10px] text-slate-500">{ar ? 'اتصال Binance / WebSocket' : 'Market Feed Status'}</div>
            <div className="mt-2 flex items-center gap-2 font-mono text-sm font-bold text-cyan-200">
              {diagnostics?.binanceRestConnected ? (
                <CheckCircle2 className="h-4 w-4 text-emerald-300" />
              ) : (
                <XCircle className="h-4 w-4 text-amber-300" />
              )}
              <span>{diagnostics?.wsMode || 'checking'}</span>
            </div>
            <div className="mt-1 text-[10px] text-slate-500">
              Weight: {diagnostics?.rateLimitUsedWeight ?? '—'} · Latency: {diagnostics?.dataLatencyMs ?? '—'}ms
            </div>
          </article>

          <article className="rounded-xl border border-[#1B2942] bg-[#0B1220] p-4">
            <div className="text-[10px] text-slate-500">{ar ? 'سياسة توكن تيليغرام' : 'Telegram Token Policy'}</div>
            <div className="mt-2 font-mono text-sm font-bold text-cyan-200">
              {diagnostics?.telegramTokenConfigured ? (
                <span className="text-emerald-300">SERVER {diagnostics.telegramTokenSource?.toUpperCase() || 'ENV'}</span>
              ) : (
                <span className="text-amber-300">{ar ? 'غير مهيأ على الخادم' : 'NOT CONFIGURED'}</span>
              )}
            </div>
            <div className="mt-1 text-[10px] text-slate-500">
              {ar ? 'مخفي ومحصور ببيئة الخادم' : 'Strictly server-side env'}
            </div>
          </article>

          <article className="rounded-xl border border-[#1B2942] bg-[#0B1220] p-4">
            <div className="text-[10px] text-slate-500">{ar ? 'سجل تسليم تيليغرام' : 'Telegram Delivery Logs'}</div>
            <div className="mt-2 font-mono text-lg font-black">
              <span className="text-emerald-300">{sentLogs.length} {ar ? 'ناجح' : 'Sent'}</span>
              {' / '}
              <span className="text-rose-300">{failedLogs.length} {ar ? 'فشل' : 'Fail'}</span>
            </div>
            <div className="mt-1 text-[10px] text-slate-500">
              {ar ? `إجمالي الإشارات التاريخية: ${signalHistory.length}` : `Signal events: ${signalHistory.length}`}
            </div>
          </article>

          <article className="rounded-xl border border-[#1B2942] bg-[#0B1220] p-4">
            <div className="text-[10px] text-slate-500">{ar ? 'المجدول والماسح' : 'Scanner Scheduler'}</div>
            <div className="mt-2 font-mono text-sm font-bold text-white">
              {diagnostics?.schedulerPaused
                ? ar ? 'متوقف مؤقتاً' : 'PAUSED'
                : diagnostics?.schedulerRunning
                  ? ar ? 'يعمل دورياً' : 'ACTIVE'
                  : 'READY'}
            </div>
            <div className="mt-1 text-[10px] text-slate-500">
              Pairs: {diagnostics?.scannedPairsCount ?? 0}
            </div>
          </article>

          <article className="rounded-xl border border-[#1B2942] bg-[#0B1220] p-4">
            <div className="text-[10px] text-slate-500">{ar ? 'حالة الإعدادات والماسح' : 'Telegram Alerts Enabled'}</div>
            <div className="mt-2 flex items-center gap-2 text-sm font-bold text-cyan-200">
              <Database className="h-4 w-4 text-cyan-300" />
              <span>{settings.telegram.enabled ? (ar ? 'مفعّل' : 'Enabled') : ar ? 'معطّل' : 'Disabled'}</span>
            </div>
            <div className="mt-1 text-[10px] text-slate-500">
              {ar ? `التنبيهات المسجلة: ${alerts.length}` : `Logged alerts: ${alerts.length}`}
            </div>
          </article>
        </section>

        <section className="rounded-2xl border border-[#1B2942] bg-[#0B1220] p-3 sm:p-5">
          <div className="mb-3 flex items-center gap-2 text-xs font-bold text-cyan-200">
            <Bell className="h-4 w-4" />
            {ar ? 'التنبيهات وسجل تسليم تيليغرام' : 'Alerts & Telegram delivery history'}
          </div>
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
          <div className="mb-3 flex items-center gap-2 text-xs font-bold text-cyan-200">
            <Settings2 className="h-4 w-4" />
            {ar ? 'صحة النظام وإعدادات الماسح' : 'System health & scanner configuration'}
          </div>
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
          <div>
            <h3 className="text-sm font-black">{ar ? 'الربط السريع بإدارة المنصة والأقسام' : 'Platform Administration & Connected Modules'}</h3>
          </div>
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-4">
            {adminLinks.map((item) => {
              const Icon = item.icon;
              return (
                <button
                  key={item.path}
                  onClick={() => onNavigate(item.path)}
                  className="group rounded-2xl border border-[#1B2942] bg-[#0B1220] p-4 text-start transition hover:border-cyan-400/30 hover:bg-[#0E1A2B]"
                >
                  <div className="flex items-center justify-between">
                    <span className="rounded-xl border border-cyan-400/20 bg-cyan-400/10 p-2 text-cyan-200">
                      <Icon className="h-4 w-4" />
                    </span>
                    <ExternalLink className="h-3.5 w-3.5 text-slate-600 group-hover:text-cyan-200" />
                  </div>
                  <h4 className="mt-3 text-sm font-bold">{item.label}</h4>
                  <p className="mt-1 text-[10px] leading-5 text-slate-500">{item.detail}</p>
                </button>
              );
            })}
          </div>
        </section>
      </main>
    </div>
  );
};
