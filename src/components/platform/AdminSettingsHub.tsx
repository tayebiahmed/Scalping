import React, { useState } from 'react';
import { Bot, Cable, Cpu, Settings2, SlidersHorizontal } from 'lucide-react';
import type {
  AlertLogEntry,
  ConnectionDiagnostics,
  Language,
  PaperPortfolioConfig,
  ScannerSettings,
  SignalHistoryEntry,
} from '../../engine/types.ts';
import type { BinanceSpotStatus } from '../PaperPortfolioView.tsx';
import type { TrainingParameterSuggestion } from '../../engine/trainingTypes.ts';
import { AlertsAndTelegramView } from '../AlertsAndTelegramView.tsx';
import { SettingsAndHealthView } from '../SettingsAndHealthView.tsx';
import { GeminiConnectionPanel } from '../strategy-intelligence/GeminiConnectionPanel.tsx';
import { AdminPlatformOpsView } from './AdminPlatformOpsView.tsx';

type SettingsSection = 'ai' | 'telegram' | 'scanner' | 'platform';

interface AdminSettingsHubProps {
  lang: Language;
  settings: ScannerSettings;
  diagnostics: ConnectionDiagnostics | null;
  alerts: AlertLogEntry[];
  signalHistory: SignalHistoryEntry[];
  availableSymbols: string[];
  soundEnabled: boolean;
  binanceSpotStatus?: BinanceSpotStatus | null;
  paperConfig?: PaperPortfolioConfig;
  pendingTrainingProposal?: TrainingParameterSuggestion | null;
  onClearPendingTrainingProposal?: () => void;
  onUpdateSettings: (patch: Partial<ScannerSettings>) => Promise<void>;
  onResetSettings: (preserveTelegramConnection?: boolean) => Promise<ScannerSettings>;
  onToggleScheduler: (pause: boolean) => Promise<void>;
  onRefreshDiagnostics: () => Promise<void>;
  onRefreshAlerts: () => Promise<void>;
  onClearAlerts: () => Promise<void>;
  onToggleSound: (enabled: boolean) => void;
  onUpdatePaperConfig?: (patch: Partial<PaperPortfolioConfig>) => Promise<{ ok: boolean; error?: string } | void>;
  onRefreshBinanceStatus?: (forceRefresh?: boolean) => Promise<void>;
  initialSection?: SettingsSection;
}

export const AdminSettingsHub: React.FC<AdminSettingsHubProps> = ({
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
  onUpdateSettings,
  onResetSettings,
  onToggleScheduler,
  onRefreshDiagnostics,
  onRefreshAlerts,
  onClearAlerts,
  onToggleSound,
  onUpdatePaperConfig,
  onRefreshBinanceStatus,
  initialSection = 'ai',
}) => {
  const isAr = lang === 'ar';
  const [section, setSection] = useState<SettingsSection>(initialSection);
  const sections: Array<{ id: SettingsSection; label: string; icon: React.FC<{ className?: string }> }> = [
    { id: 'ai', label: isAr ? 'الاتصال بالذكاء الاصطناعي' : 'AI Connections', icon: Cpu },
    { id: 'telegram', label: isAr ? 'إعدادات Telegram' : 'Telegram', icon: Bot },
    { id: 'scanner', label: isAr ? 'الماسح وواجهات API' : 'Scanner & APIs', icon: SlidersHorizontal },
    { id: 'platform', label: isAr ? 'إعدادات المنصة' : 'Platform', icon: Settings2 },
  ];

  return (
    <div dir={isAr ? 'rtl' : 'ltr'} className="space-y-5">
      <header className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <div className="flex items-center gap-2 text-xs font-semibold text-emerald-700">
              <Settings2 className="h-4 w-4" />
              {isAr ? 'مركز التحكم المركزي' : 'Central Control Center'}
            </div>
            <h1 className="mt-1 text-xl font-black text-slate-900">
              {isAr ? 'إعدادات ScalpingDZ' : 'ScalpingDZ Settings'}
            </h1>
            <p className="mt-1 max-w-3xl text-xs leading-6 text-slate-500">
              {isAr
                ? 'جميع إعدادات الاتصالات والماسح والمنصة في مكان واحد. لا يتم عرض المفاتيح السرية أو إرسالها إلى المتصفح.'
                : 'Manage integrations, scanner behavior, and platform controls from one place. Secret keys are never exposed to the browser.'}
            </p>
          </div>
          <span className="rounded-full border border-emerald-200 bg-emerald-50 px-3 py-1 text-[11px] font-bold text-emerald-700">
            {isAr ? 'إدارة المدير' : 'Administrator'}
          </span>
        </div>
        <nav className="mt-5 grid grid-cols-2 gap-2 xl:grid-cols-4">
          {sections.map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              type="button"
              onClick={() => setSection(id)}
              className={`flex min-h-11 items-center justify-center gap-2 rounded-xl border px-3 py-2 text-xs font-bold transition-colors ${
                section === id
                  ? 'border-emerald-600 bg-emerald-600 text-white shadow-sm'
                  : 'border-slate-200 bg-slate-50 text-slate-600 hover:border-emerald-300 hover:bg-emerald-50'
              }`}
            >
              <Icon className="h-4 w-4 shrink-0" />
              <span>{label}</span>
            </button>
          ))}
        </nav>
      </header>

      {section === 'ai' && (
        <div className="space-y-4">
          <GeminiConnectionPanel lang={lang} />
          <section className="rounded-xl border border-slate-200 bg-white p-5">
            <div className="flex items-center gap-2">
              <Cable className="h-4 w-4 text-slate-500" />
              <h2 className="text-sm font-bold text-slate-900">ChatGPT / OpenAI API</h2>
              <span className="ms-auto rounded-full border border-amber-200 bg-amber-50 px-2.5 py-1 text-[10px] font-bold text-amber-700">
                {isAr ? 'المرحلة التالية' : 'Next phase'}
              </span>
            </div>
            <p className="mt-2 text-xs leading-6 text-slate-500">
              {isAr
                ? 'سيظهر هنا اختبار اتصال ChatGPT والتحكم في المحرك الرئيسي بعد إضافة مسار OpenAI الآمن إلى الخادم. لا نحتاج إلى كلمة مرور حساب ChatGPT.'
                : 'The ChatGPT connection test and primary-engine controls will appear here after the secure OpenAI server integration is added. Your ChatGPT account password is not needed.'}
            </p>
            <p className="mt-2 font-mono text-[11px] text-slate-400">OPENAI_API_KEY · server-side secret</p>
          </section>
        </div>
      )}

      {section === 'telegram' && (
        <AlertsAndTelegramView
          settings={settings}
          diagnostics={diagnostics}
          alerts={alerts}
          signalHistory={signalHistory}
          availableSymbols={availableSymbols}
          lang={lang}
          onUpdateSettings={onUpdateSettings}
          onResetSettings={onResetSettings}
          onRefreshAlerts={onRefreshAlerts}
          onClearAlerts={onClearAlerts}
          soundEnabled={soundEnabled}
          onToggleSound={onToggleSound}
        />
      )}

      {section === 'scanner' && (
        <SettingsAndHealthView
          settings={settings}
          diagnostics={diagnostics}
          binanceSpotStatus={binanceSpotStatus}
          paperConfig={paperConfig}
          lang={lang}
          pendingTrainingProposal={pendingTrainingProposal}
          onClearPendingTrainingProposal={onClearPendingTrainingProposal}
          onUpdateSettings={onUpdateSettings}
          onResetSettings={onResetSettings}
          onToggleScheduler={onToggleScheduler}
          onRefreshDiagnostics={onRefreshDiagnostics}
          onUpdatePaperConfig={onUpdatePaperConfig}
          onRefreshBinanceStatus={onRefreshBinanceStatus}
        />
      )}

      {section === 'platform' && (
        <AdminPlatformOpsView
          lang={lang}
          initialTab="settings"
          binanceSpotStatus={binanceSpotStatus}
          onRefreshBinanceStatus={onRefreshBinanceStatus}
        />
      )}
    </div>
  );
};
