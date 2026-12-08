import React, { useState } from 'react';
import {
  BarChart3,
  Database,
  ExternalLink,
  FileClock,
  FlaskConical,
  Globe,
  Layers,
  LayoutTemplate,
  LogOut,
  Menu,
  Radar,
  Settings2,
  ShieldCheck,
  TrendingUp,
  Users,
  X,
} from 'lucide-react';
import type { PlatformUser } from '../../engine/platformTypes.ts';
import type {
  AlertLogEntry,
  ConnectionDiagnostics,
  ScannerSettings,
  SignalHistoryEntry,
} from '../../engine/types.ts';
import type { TrainingParameterSuggestion } from '../../engine/trainingTypes.ts';
import type {
  PaperPortfolioConfig,
  PaperPortfolioState,
  PaperPortfolioStats,
  PaperStrategyOpportunity,
  Timeframe,
  UnifiedScanResult,
} from '../../engine/types.ts';
import {
  PaperPortfolioView,
  type BinanceSpotStatus,
  type PaperAutoTradingStatus,
} from '../PaperPortfolioView.tsx';
import type { Language } from '../../i18n.ts';
import { t } from '../../i18n.ts';
import { AdminMarketsAndSignalsView } from './AdminMarketsAndSignalsView.tsx';
import { AdminMemberPageEditorView } from './AdminMemberPageEditorView.tsx';
import { AdminPlatformOpsView } from './AdminPlatformOpsView.tsx';
import { AdminSettingsHub } from './AdminSettingsHub.tsx';
import { AdminUsersView } from './AdminUsersView.tsx';
import { StrategyIntelligenceCenterView } from '../strategy-intelligence/StrategyIntelligenceCenterView.tsx';

export type AdminConsolePageId =
  | 'adminUsers'
  | 'adminMarkets'
  | 'adminSignals'
  | 'adminMemberPage'
  | 'adminStrategyIntel'
  | 'adminPaperTrading'
  | 'adminDemo'
  | 'adminAudit'
  | 'adminData'
  | 'adminSettings';

interface AdminConsoleShellProps {
  lang: Language;
  onToggleLang: () => void;
  currentUser: PlatformUser;
  activePage: AdminConsolePageId;
  onSelectPage: (page: AdminConsolePageId) => void;
  onOpenScanner: () => void;
  onOpenMemberPortal: () => void;
  onLogout: () => void;
  paperPortfolio: PaperPortfolioState;
  paperStats: PaperPortfolioStats;
  autoTradingStatus?: PaperAutoTradingStatus | null;
  binanceSpotStatus?: BinanceSpotStatus | null;
  scanResults?: UnifiedScanResult[];
  onUpdatePaperConfig: (
    patch: Partial<PaperPortfolioConfig>
  ) => Promise<{ ok: boolean; error?: string } | void>;
  onOpenPaperOpportunity?: (
    opp: PaperStrategyOpportunity
  ) => Promise<{ ok: boolean; error?: string }>;
  onClosePaperPosition: (
    id: string
  ) => Promise<{ ok: boolean; error?: string } | void>;
  onResetPaperPortfolio: (startingBalanceUsd?: number) => Promise<void>;
  onOpenPaperChart: (symbol: string, tf?: Timeframe) => void;
  onTriggerScan?: () => Promise<void>;
  onRefreshBinanceStatus?: (forceRefresh?: boolean) => Promise<void>;
  settings: ScannerSettings;
  diagnostics: ConnectionDiagnostics | null;
  alerts: AlertLogEntry[];
  signalHistory: SignalHistoryEntry[];
  availableSymbols: string[];
  soundEnabled: boolean;
  pendingTrainingProposal?: TrainingParameterSuggestion | null;
  onClearPendingTrainingProposal?: () => void;
  onUpdateSettings: (patch: Partial<ScannerSettings>) => Promise<void>;
  onResetSettings: (preserveTelegramConnection?: boolean) => Promise<ScannerSettings>;
  onToggleScheduler: (pause: boolean) => Promise<void>;
  onRefreshDiagnostics: () => Promise<void>;
  onRefreshAlerts: () => Promise<void>;
  onClearAlerts: () => Promise<void>;
  onToggleSound: (enabled: boolean) => void;
  initialSettingsSection?: 'ai' | 'telegram' | 'scanner' | 'platform';
}

export const AdminConsoleShell: React.FC<AdminConsoleShellProps> = ({
  lang,
  onToggleLang,
  currentUser,
  activePage,
  onSelectPage,
  onOpenScanner,
  onOpenMemberPortal,
  onLogout,
  paperPortfolio,
  paperStats,
  autoTradingStatus,
  binanceSpotStatus,
  scanResults,
  onUpdatePaperConfig,
  onOpenPaperOpportunity,
  onClosePaperPosition,
  onResetPaperPortfolio,
  onOpenPaperChart,
  onTriggerScan,
  onRefreshBinanceStatus,
  settings,
  diagnostics,
  alerts,
  signalHistory,
  availableSymbols,
  soundEnabled,
  pendingTrainingProposal,
  onClearPendingTrainingProposal,
  onUpdateSettings,
  onResetSettings,
  onToggleScheduler,
  onRefreshDiagnostics,
  onRefreshAlerts,
  onClearAlerts,
  onToggleSound,
  initialSettingsSection,
}) => {
  const isAr = lang === 'ar';
  const dict = t(lang);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const navGroups: Array<{
    groupLabel: string;
    items: Array<{
      id: AdminConsolePageId;
      label: string;
      icon: React.FC<{ className?: string }>;
    }>;
  }> = [
    {
      groupLabel: isAr ? '01. الأعضاء والأسواق' : '01. Members & Markets',
      items: [
        { id: 'adminUsers', label: dict.navAdminUsers, icon: Users },
        { id: 'adminMarkets', label: dict.navAdminMarkets, icon: TrendingUp },
        { id: 'adminSignals', label: dict.navAdminSignals, icon: Layers },
      ],
    },
    {
      groupLabel: isAr ? '02. إعدادات تجربة الأعضاء' : '02. Member Portal Experience',
      items: [
        { id: 'adminMemberPage', label: dict.navAdminMemberPage, icon: LayoutTemplate },
        { id: 'adminPaperTrading', label: isAr ? 'التداول الآلي (Spot)' : 'Auto Spot Trading', icon: FlaskConical },
      ],
    },
    {
      groupLabel: isAr ? '03. العمليات والحوكمة' : '03. Operations & Governance',
      items: [
        { id: 'adminDemo', label: dict.navAdminDemo, icon: FlaskConical },
        { id: 'adminAudit', label: dict.navAdminAudit, icon: FileClock },
        { id: 'adminData', label: dict.navAdminData, icon: Database },
        { id: 'adminSettings', label: isAr ? 'الإعدادات' : 'Settings', icon: Settings2 },
      ],
    },
  ];

  const allItems = navGroups.flatMap((g) => g.items);

  const topNavLinks: Array<{ id: AdminConsolePageId; label: string }> = [
    { id: 'adminUsers', label: dict.navAdminUsers },
    { id: 'adminMarkets', label: dict.navAdminMarkets },
    { id: 'adminSignals', label: dict.navAdminSignals },
    { id: 'adminMemberPage', label: dict.navAdminMemberPage },
    { id: 'adminPaperTrading', label: isAr ? 'التداول الآلي (Spot)' : 'Auto Spot Trading' },
  ];

  return (
    <div
      dir={isAr ? 'rtl' : 'ltr'}
      className="admin-console-shell min-h-screen w-full max-w-full overflow-x-clip text-slate-100 flex flex-col"
    >
      {/* Standalone Admin Management Top Bar */}
      <header className="admin-console-topbar sticky top-0 z-30 w-full backdrop-blur-xl border-b px-3 sm:px-5 lg:px-8 h-16 flex items-center justify-between gap-4 lg:gap-8">
        <div className="flex items-center gap-2.5 min-w-0 shrink-0">
          <button
            type="button"
            onClick={() => setMobileMenuOpen((v) => !v)}
            className="lg:hidden p-2 rounded-lg border border-[#DCE4EF] text-slate-600 shrink-0"
            aria-label="Menu"
          >
            {mobileMenuOpen ? <X className="w-4 h-4" /> : <Menu className="w-4 h-4" />}
          </button>
          <a
            href="/admin/users"
            onClick={(e) => {
              e.preventDefault();
              onSelectPage('adminUsers');
            }}
            className="inline-flex items-center gap-2 text-sm sm:text-base font-bold tracking-tight text-white whitespace-nowrap shrink-0"
          >
            <ShieldCheck className="w-4 h-4 text-[#0F9D78] shrink-0" />
            <span>
              SCALPING DZ <span className="text-emerald-300">CONTROL</span>
            </span>
          </a>
        </div>

        <nav className="hidden xl:flex items-center gap-6 text-xs font-medium text-slate-400">
          {topNavLinks.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => onSelectPage(item.id)}
              className={`whitespace-nowrap shrink-0 transition-colors hover:text-white ${
                activePage === item.id
                  ? 'text-emerald-300 underline underline-offset-8 decoration-emerald-400'
                  : ''
              }`}
            >
              {item.label}
            </button>
          ))}
        </nav>

        <div className="flex items-center gap-2 shrink-0">
          <a
            href="/admin/strategy-intelligence"
            onClick={(e) => {
              e.preventDefault();
              window.history.pushState(null, '', '/admin/strategy-intelligence');
              window.dispatchEvent(new PopStateEvent('popstate'));
            }}
            className="admin-console-action inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-emerald-300 text-xs font-bold whitespace-nowrap shrink-0 transition-all shadow-sm"
          >
            <BarChart3 className="w-3.5 h-3.5 text-[#0F9D78]" />
            <span>{isAr ? 'مركز ذكاء الاستراتيجيات المستقل ↗' : 'Strategy Intel Center (Standalone) ↗'}</span>
          </a>

          <button
            type="button"
            onClick={onOpenScanner}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-500/15 border border-emerald-400/30 hover:bg-emerald-500/25 text-emerald-100 text-xs font-medium whitespace-nowrap shrink-0 transition-colors"
          >
            <Radar className="w-3.5 h-3.5 text-[#0F9D78]" />
            <span>{isAr ? 'صفحة الفحص (Scanner)' : 'Admin Scanner'}</span>
          </button>

          <button
            type="button"
            onClick={onOpenMemberPortal}
            className="hidden sm:inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-white/10 bg-white/[0.04] text-xs font-medium text-slate-300 hover:border-emerald-400/40 hover:text-white whitespace-nowrap shrink-0 transition-colors"
          >
            <ExternalLink className="w-3.5 h-3.5 text-[#C58B16]" />
            <span>{dict.navMemberPortalPreview}</span>
          </button>

          <button
            type="button"
            onClick={onToggleLang}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-white/10 bg-white/[0.04] text-xs text-slate-300 hover:text-white whitespace-nowrap shrink-0"
          >
            <Globe className="w-3.5 h-3.5 text-[#3B82F6]" />
            <span>{isAr ? 'EN' : 'AR'}</span>
          </button>

          <button
            type="button"
            onClick={onLogout}
            title={isAr ? 'تسجيل الخروج' : 'Sign Out'}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-white/10 text-slate-300 hover:text-rose-300 hover:border-rose-500/40 text-xs shrink-0"
          >
            <LogOut className="w-3.5 h-3.5" />
          </button>
        </div>
      </header>

      <div className="flex-1 flex min-w-0 w-full relative">
        {mobileMenuOpen && (
          <div
            className="fixed inset-0 top-14 z-20 bg-slate-900/25 backdrop-blur-xs lg:hidden"
            onClick={() => setMobileMenuOpen(false)}
          />
        )}

        {/* Dedicated Admin Management Sidebar */}
        <aside
          className={`${
            mobileMenuOpen
              ? 'fixed inset-y-14 start-0 z-30 block w-72 max-w-[85vw] overflow-y-auto shadow-2xl'
              : 'hidden'
          } admin-console-sidebar lg:block lg:w-64 shrink-0 border-e p-4 space-y-5`}
        >
          <div className="admin-console-user px-3 py-2.5 rounded-lg border space-y-1">
            <div className="text-[11px] font-semibold text-emerald-300">
              {isAr ? 'لوحة إدارة المنصة المستقلة' : 'Standalone Admin Console'}
            </div>
            <div className="text-xs font-medium text-slate-100 truncate">
              {currentUser.displayName} (@{currentUser.username})
            </div>
          </div>

          <div className="space-y-5">
            {navGroups.map((group) => (
              <div key={group.groupLabel} className="space-y-1">
                <div className="px-3 pb-1 text-[10px] font-semibold tracking-wider text-slate-400">
                  {group.groupLabel}
                </div>
                {group.items.map((item) => {
                  const Icon = item.icon;
                  const active = activePage === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => {
                        onSelectPage(item.id);
                        setMobileMenuOpen(false);
                      }}
                      className={`w-full flex items-center justify-between px-3 py-2 rounded-lg text-xs font-medium transition-colors whitespace-nowrap ${
                        active
                          ? 'bg-emerald-400/10 text-emerald-200 border border-emerald-400/25'
                          : 'text-slate-400 hover:text-white hover:bg-white/[0.06]'
                      }`}
                    >
                      <div className="flex items-center gap-2.5 truncate">
                        <Icon className="w-4 h-4 shrink-0" />
                        <span className="truncate">{item.label}</span>
                      </div>
                      {item.id === 'adminStrategyIntel' && (
                        <span className="text-[10px] px-1.5 py-0.5 rounded font-bold bg-emerald-400/15 text-emerald-300">
                          QUANT
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            ))}
          </div>

          <div className="pt-4 border-t border-white/10 space-y-2">
            <button
              type="button"
              onClick={onOpenScanner}
              className="w-full flex items-center justify-center gap-2 px-3 py-2 rounded-lg bg-emerald-500/10 border border-emerald-400/25 text-emerald-200 hover:bg-emerald-500/20 text-xs font-semibold transition-colors"
            >
              <Radar className="w-3.5 h-3.5" />
              <span>{isAr ? 'الانتقال إلى صفحة الفحص' : 'Open Scanner Station'}</span>
            </button>
            <button
              type="button"
              onClick={onOpenMemberPortal}
              className="w-full flex items-center justify-center gap-2 px-3 py-2 rounded-lg bg-[#F1F5F9] border border-[#DCE4EF] text-slate-600 hover:text-white text-xs font-medium transition-colors"
            >
              <ExternalLink className="w-3.5 h-3.5" />
              <span>{dict.navMemberPortalPreview}</span>
            </button>
          </div>
        </aside>

        {/* Main Standalone Admin Content */}
        <main className="admin-console-main flex-1 min-w-0 w-full p-4 sm:p-6 lg:p-7 space-y-6 max-w-[1600px] mx-auto">
          <nav
            aria-label={isAr ? 'أقسام الإدارة' : 'Admin Sections'}
            className="lg:hidden flex items-center gap-1.5 overflow-x-auto pb-1"
          >
            {allItems.map((item) => {
              const Icon = item.icon;
              const active = activePage === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onSelectPage(item.id)}
                  className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 border transition-colors ${
                    active
                      ? 'bg-emerald-400/10 text-emerald-200 border-emerald-400/30'
                      : 'bg-white/[0.04] text-slate-300 border-white/10 hover:text-white'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5 shrink-0" />
                  <span>{item.label}</span>
                </button>
              );
            })}
          </nav>

          {activePage === 'adminUsers' && (
            <AdminUsersView lang={lang} currentUserId={currentUser.id} />
          )}
          {activePage === 'adminMarkets' && (
            <AdminMarketsAndSignalsView lang={lang} initialTab="markets" />
          )}
          {activePage === 'adminSignals' && (
            <AdminMarketsAndSignalsView lang={lang} initialTab="signals" />
          )}
          {activePage === 'adminMemberPage' && (
            <AdminMemberPageEditorView
              lang={lang}
              onToggleLang={onToggleLang}
              user={currentUser}
            />
          )}
          {activePage === 'adminStrategyIntel' && (
            <StrategyIntelligenceCenterView lang={lang} />
          )}
          {activePage === 'adminPaperTrading' && (
            <PaperPortfolioView
              portfolio={paperPortfolio}
              stats={paperStats}
              autoTradingStatus={autoTradingStatus}
              binanceSpotStatus={binanceSpotStatus}
              scanResults={scanResults}
              lang={lang}
              onUpdateConfig={onUpdatePaperConfig}
              onOpenOpportunity={onOpenPaperOpportunity}
              onClosePosition={onClosePaperPosition}
              onResetPortfolio={onResetPaperPortfolio}
              onOpenChart={onOpenPaperChart}
              onTriggerScan={onTriggerScan}
              onRefreshBinanceStatus={onRefreshBinanceStatus}
              onGoToRadar={onOpenScanner}
            />
          )}
          {activePage === 'adminDemo' && (
            <AdminPlatformOpsView lang={lang} initialTab="demo" />
          )}
          {activePage === 'adminAudit' && (
            <AdminPlatformOpsView lang={lang} initialTab="audit" />
          )}
          {activePage === 'adminData' && (
            <AdminPlatformOpsView lang={lang} initialTab="data" />
          )}
          {activePage === 'adminSettings' && (
            <AdminSettingsHub
              lang={lang}
              settings={settings}
              diagnostics={diagnostics}
              alerts={alerts}
              signalHistory={signalHistory}
              availableSymbols={availableSymbols}
              soundEnabled={soundEnabled}
              binanceSpotStatus={binanceSpotStatus}
              paperConfig={paperPortfolio.config}
              pendingTrainingProposal={pendingTrainingProposal}
              onClearPendingTrainingProposal={onClearPendingTrainingProposal}
              onUpdateSettings={onUpdateSettings}
              onResetSettings={onResetSettings}
              onToggleScheduler={onToggleScheduler}
              onRefreshDiagnostics={onRefreshDiagnostics}
              onRefreshAlerts={onRefreshAlerts}
              onClearAlerts={onClearAlerts}
              onToggleSound={onToggleSound}
              onUpdatePaperConfig={onUpdatePaperConfig}
              onRefreshBinanceStatus={onRefreshBinanceStatus}
              initialSection={initialSettingsSection}
            />
          )}
        </main>
      </div>
    </div>
  );
};
