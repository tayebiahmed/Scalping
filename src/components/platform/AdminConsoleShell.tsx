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
import type { Language } from '../../i18n.ts';
import { t } from '../../i18n.ts';
import { AdminMarketsAndSignalsView } from './AdminMarketsAndSignalsView.tsx';
import { AdminMemberPageEditorView } from './AdminMemberPageEditorView.tsx';
import { AdminPlatformOpsView } from './AdminPlatformOpsView.tsx';
import { AdminStrategyIntelligenceView } from './AdminStrategyIntelligenceView.tsx';
import { AdminUsersView } from './AdminUsersView.tsx';

export type AdminConsolePageId =
  | 'adminUsers'
  | 'adminMarkets'
  | 'adminSignals'
  | 'adminMemberPage'
  | 'adminStrategyIntel'
  | 'adminDemo'
  | 'adminAudit'
  | 'adminData'
  | 'adminPlatSettings';

interface AdminConsoleShellProps {
  lang: Language;
  onToggleLang: () => void;
  currentUser: PlatformUser;
  activePage: AdminConsolePageId;
  onSelectPage: (page: AdminConsolePageId) => void;
  onOpenScanner: () => void;
  onOpenMemberPortal: () => void;
  onLogout: () => void;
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
      groupLabel: isAr ? '02. بوابة الأعضاء والذكاء' : '02. Member UI & Intelligence',
      items: [
        { id: 'adminMemberPage', label: dict.navAdminMemberPage, icon: LayoutTemplate },
        { id: 'adminStrategyIntel', label: dict.navAdminStrategyIntel, icon: BarChart3 },
      ],
    },
    {
      groupLabel: isAr ? '03. العمليات والحوكمة' : '03. Operations & Governance',
      items: [
        { id: 'adminDemo', label: dict.navAdminDemo, icon: FlaskConical },
        { id: 'adminAudit', label: dict.navAdminAudit, icon: FileClock },
        { id: 'adminData', label: dict.navAdminData, icon: Database },
        { id: 'adminPlatSettings', label: dict.navAdminPlatSettings, icon: Settings2 },
      ],
    },
  ];

  const allItems = navGroups.flatMap((g) => g.items);

  const topNavLinks: Array<{ id: AdminConsolePageId; label: string }> = [
    { id: 'adminUsers', label: dict.navAdminUsers },
    { id: 'adminMarkets', label: dict.navAdminMarkets },
    { id: 'adminSignals', label: dict.navAdminSignals },
    { id: 'adminMemberPage', label: dict.navAdminMemberPage },
    { id: 'adminStrategyIntel', label: dict.navAdminStrategyIntel },
  ];

  return (
    <div
      dir={isAr ? 'rtl' : 'ltr'}
      className="min-h-screen w-full max-w-full overflow-x-clip bg-[#060A13] text-[#E6EDF7] flex flex-col"
    >
      {/* Standalone Admin Management Top Bar */}
      <header className="sticky top-0 z-30 w-full bg-[#060A13]/90 backdrop-blur-xl border-b border-white/[0.08] shadow-[0_8px_30px_rgba(0,0,0,0.2)] px-3 sm:px-5 lg:px-8 h-16 flex items-center justify-between gap-4 lg:gap-8">
        <div className="flex items-center gap-2.5 min-w-0 shrink-0">
          <button
            type="button"
            onClick={() => setMobileMenuOpen((v) => !v)}
            className="lg:hidden p-2 rounded-lg border border-[#1B2942] text-slate-300 shrink-0"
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
            <ShieldCheck className="w-4 h-4 text-[#10B981] shrink-0" />
            <span>
              CryptoScanner <span className="text-[#F0B90B]">Admin</span>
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
                  ? 'text-[#F0B90B] underline underline-offset-8 decoration-[#F0B90B]'
                  : ''
              }`}
            >
              {item.label}
            </button>
          ))}
        </nav>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={onOpenScanner}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#10B981] hover:bg-[#0ea271] text-[#05100D] text-xs font-bold whitespace-nowrap shrink-0 transition-colors"
          >
            <Radar className="w-3.5 h-3.5" />
            <span>{isAr ? 'صفحة الفحص (Scanner)' : 'Admin Scanner'}</span>
          </button>

          <button
            type="button"
            onClick={onOpenMemberPortal}
            className="hidden sm:inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#1B2942] bg-[#0B1220] text-xs font-medium text-slate-200 hover:border-[#10B981]/50 whitespace-nowrap shrink-0 transition-colors"
          >
            <ExternalLink className="w-3.5 h-3.5 text-[#F0B90B]" />
            <span>{dict.navMemberPortalPreview}</span>
          </button>

          <button
            type="button"
            onClick={onToggleLang}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-[#1B2942] bg-[#0B1220] text-xs text-slate-300 hover:text-white whitespace-nowrap shrink-0"
          >
            <Globe className="w-3.5 h-3.5 text-[#3B82F6]" />
            <span>{isAr ? 'EN' : 'AR'}</span>
          </button>

          <button
            type="button"
            onClick={onLogout}
            title={isAr ? 'تسجيل الخروج' : 'Sign Out'}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[#1B2942] text-slate-300 hover:text-rose-300 hover:border-rose-500/40 text-xs shrink-0"
          >
            <LogOut className="w-3.5 h-3.5" />
          </button>
        </div>
      </header>

      <div className="flex-1 flex min-w-0 w-full relative">
        {mobileMenuOpen && (
          <div
            className="fixed inset-0 top-14 z-20 bg-black/60 backdrop-blur-xs lg:hidden"
            onClick={() => setMobileMenuOpen(false)}
          />
        )}

        {/* Dedicated Admin Management Sidebar */}
        <aside
          className={`${
            mobileMenuOpen
              ? 'fixed inset-y-14 start-0 z-30 block w-72 max-w-[85vw] overflow-y-auto shadow-2xl'
              : 'hidden'
          } lg:block lg:w-64 shrink-0 bg-[#080D18] border-e border-[#1B2942] p-4 space-y-5`}
        >
          <div className="px-3 py-2.5 rounded-lg bg-[#0D1526] border border-[#1E2D47] space-y-1">
            <div className="text-[11px] font-semibold text-[#F0B90B]">
              {isAr ? 'لوحة إدارة المنصة المستقلة' : 'Standalone Admin Console'}
            </div>
            <div className="text-xs font-medium text-white truncate">
              {currentUser.displayName} (@{currentUser.username})
            </div>
          </div>

          <div className="space-y-5">
            {navGroups.map((group) => (
              <div key={group.groupLabel} className="space-y-1">
                <div className="px-3 pb-1 text-[10px] font-semibold tracking-wider text-slate-500">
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
                      className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-xs font-medium transition-colors whitespace-nowrap ${
                        active
                          ? 'bg-[#121D33] text-[#F0B90B] border border-[#243759]'
                          : 'text-slate-400 hover:text-white hover:bg-[#0D1424]'
                      }`}
                    >
                      <Icon className="w-4 h-4 shrink-0" />
                      <span className="truncate">{item.label}</span>
                    </button>
                  );
                })}
              </div>
            ))}
          </div>

          <div className="pt-4 border-t border-[#1E2D47] space-y-2">
            <button
              type="button"
              onClick={onOpenScanner}
              className="w-full flex items-center justify-center gap-2 px-3 py-2 rounded-lg bg-[#10B981]/15 border border-[#10B981]/40 text-[#10B981] hover:bg-[#10B981]/25 text-xs font-semibold transition-colors"
            >
              <Radar className="w-3.5 h-3.5" />
              <span>{isAr ? 'الانتقال إلى صفحة الفحص' : 'Open Scanner Station'}</span>
            </button>
            <button
              type="button"
              onClick={onOpenMemberPortal}
              className="w-full flex items-center justify-center gap-2 px-3 py-2 rounded-lg bg-[#0D1424] border border-[#1E2D47] text-slate-300 hover:text-white text-xs font-medium transition-colors"
            >
              <ExternalLink className="w-3.5 h-3.5" />
              <span>{dict.navMemberPortalPreview}</span>
            </button>
          </div>
        </aside>

        {/* Main Standalone Admin Content */}
        <main className="flex-1 min-w-0 w-full p-4 sm:p-6 lg:p-7 space-y-6 max-w-[1600px] mx-auto">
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
                      ? 'bg-[#121D33] text-[#F0B90B] border-[#F0B90B]/60'
                      : 'bg-[#0B1220] text-slate-300 border-[#1B2942] hover:text-white'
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
            <AdminStrategyIntelligenceView lang={lang} />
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
          {activePage === 'adminPlatSettings' && (
            <AdminPlatformOpsView lang={lang} initialTab="settings" />
          )}
        </main>
      </div>
    </div>
  );
};
