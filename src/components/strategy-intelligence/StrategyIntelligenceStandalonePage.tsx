import React from 'react';
import {
  Activity,
  ArrowLeft,
  ArrowRight,
  BarChart3,
  BrainCircuit,
  Compass,
  ExternalLink,
  Globe,
  Lock,
  LogOut,
  Radar,
  RefreshCw,
  ShieldCheck,
} from 'lucide-react';
import type { PlatformUser } from '../../engine/platformTypes.ts';
import type { Language } from '../../i18n.ts';
import { StrategyIntelligenceCenterView } from './StrategyIntelligenceCenterView.tsx';
import { GeminiConnectionPanel } from './GeminiConnectionPanel.tsx';

interface StrategyIntelligenceStandalonePageProps {
  lang: Language;
  onToggleLang: () => void;
  currentUser: PlatformUser;
  onNavigate: (path: string) => void;
  onLogout: () => void;
}

export const StrategyIntelligenceStandalonePage: React.FC<
  StrategyIntelligenceStandalonePageProps
> = ({ lang, onToggleLang, currentUser, onNavigate, onLogout }) => {
  const isAr = lang === 'ar';
  const BackArrow = isAr ? ArrowRight : ArrowLeft;

  return (
    <div
      dir={isAr ? 'rtl' : 'ltr'}
      className="min-h-screen w-full max-w-full overflow-x-clip bg-[#050811] text-[#E2E8F0] flex flex-col font-sans selection:bg-[#0F9D78]/30 selection:text-white"
    >
      {/* Top Institutional Standalone Command Bar (Comfortable Dark Theme) */}
      <header className="sticky top-0 z-40 w-full bg-[#080E1A]/95 backdrop-blur-xl border-b border-[#18253D] shadow-[0_8px_32px_rgba(0,0,0,0.45)] px-3 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-4">
        {/* Left: Brand Identity & Independence Badge */}
        <div className="flex items-center gap-3 min-w-0 shrink-0">
          <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-[#0F9D78]/30 via-[#0B1527] to-[#1E293B] border border-[#0F9D78]/50 flex items-center justify-center shadow-[0_0_15px_rgba(15,157,120,0.25)] shrink-0">
            <BrainCircuit className="w-5 h-5 text-[#38D6C5]" />
          </div>

          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="text-sm sm:text-base font-extrabold tracking-tight text-white flex items-center gap-1.5">
                <span>SCALPINGDZ</span>
                <span className="text-[#F0B90B] font-mono text-xs sm:text-sm font-semibold">
                  · QUANT INTELLIGENCE
                </span>
              </span>

              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md border border-emerald-500/40 bg-emerald-500/10 text-emerald-400 text-[10px] font-bold tracking-wide uppercase">
                <Lock className="w-2.5 h-2.5" />
                <span>{isAr ? 'مركز مستقل · قراءة فقط' : 'STANDALONE · READ-ONLY'}</span>
              </span>
            </div>
            <div className="text-[11px] text-slate-400 hidden sm:block truncate">
              {isAr
                ? 'مركز ذكاء الاستراتيجيات المستقل — مراقبة كمية، جودة بيانات، وتدقيق دورة الإشارات'
                : 'Standalone Strategy Intelligence Center — Multi-engine quant monitoring & data audit'}
            </div>
          </div>
        </div>

        {/* Right: Dedicated Navigation & Actions (High Contrast, Eye Comfort) */}
        <div className="flex items-center gap-2 sm:gap-2.5 shrink-0">
          {/* Quick Exit to Scanner */}
          <button
            type="button"
            onClick={() => onNavigate('/scanner')}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#1F2F4D] bg-[#0E172A] hover:bg-[#16223A] text-xs font-semibold text-slate-200 hover:text-white transition-colors shadow-sm"
          >
            <Radar className="w-3.5 h-3.5 text-[#0F9D78]" />
            <span className="hidden md:inline">{isAr ? 'صفحة الفحص' : 'Scanner Station'}</span>
          </button>

          {/* Quick Exit to Admin Platform Governance */}
          <button
            type="button"
            onClick={() => onNavigate('/admin/users')}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#1F2F4D] bg-[#0E172A] hover:bg-[#16223A] text-xs font-semibold text-slate-200 hover:text-white transition-colors shadow-sm"
          >
            <ShieldCheck className="w-3.5 h-3.5 text-[#F0B90B]" />
            <span className="hidden md:inline">{isAr ? 'إدارة المنصة' : 'Platform Admin'}</span>
          </button>

          {/* Language Toggle */}
          <button
            type="button"
            onClick={onToggleLang}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[#1F2F4D] bg-[#0E172A] hover:bg-[#16223A] text-xs text-slate-300 hover:text-white transition-colors"
            title={isAr ? 'Switch to English' : 'التحويل للعربية'}
          >
            <Globe className="w-3.5 h-3.5 text-[#38BDF8]" />
            <span className="font-semibold">{isAr ? 'EN' : 'AR'}</span>
          </button>

          {/* User Badge */}
          <div className="hidden lg:flex items-center gap-1.5 px-2.5 py-1 rounded-lg border border-[#18263E] bg-[#0A1222] text-[11px] text-slate-300">
            <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
            <span className="font-medium truncate max-w-[120px]">{currentUser.displayName}</span>
          </div>

          {/* Sign Out */}
          <button
            type="button"
            onClick={onLogout}
            title={isAr ? 'تسجيل الخروج' : 'Sign Out'}
            className="inline-flex items-center gap-1 p-2 rounded-lg border border-[#1F2F4D] bg-[#0E172A] hover:bg-rose-950/40 hover:border-rose-500/50 text-slate-400 hover:text-rose-300 transition-colors"
          >
            <LogOut className="w-3.5 h-3.5" />
          </button>
        </div>
      </header>

      {/* Main Container: Pure Dark Institutional Quant Analytics */}
      <main className="flex-1 min-w-0 w-full p-3 sm:p-5 lg:p-7 max-w-[1720px] mx-auto space-y-6">
        {/* Friendly Beginner Tip Banner */}
        <div className="rounded-xl border border-[#192742] bg-gradient-to-r from-[#0A1222] via-[#0D182E] to-[#0A1222] p-3 sm:p-4 flex flex-wrap items-center justify-between gap-3 text-xs shadow-md">
          <div className="flex items-center gap-2.5 text-slate-300">
            <Activity className="w-4 h-4 text-[#0F9D78] shrink-0" />
            <span>
              {isAr ? (
                <>
                  <strong className="text-white">نصيحة ذهبية للمبتدئ:</strong> راجع قسم{' '}
                  <span className="text-[#38D6C5] font-bold">"أفضل فرصة حالية"</span> في الأسفل،
                  والتزم دائماً بسعر الدخول ووقف الخسارة الموضحين لكل عملة لحماية محفظتك.
                </>
              ) : (
                <>
                  <strong className="text-white">Beginner Tip:</strong> Check the{' '}
                  <span className="text-[#38D6C5] font-bold">"Best Current Setup"</span> below, and
                  always follow the target and stop loss levels.
                </>
              )}
            </span>
          </div>

          <div className="flex items-center gap-2">
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[#070D18] border border-[#1D2B47] text-[11px] font-bold text-emerald-400">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
              <span>{isAr ? 'وضع القراءة والتحليل الآمن' : 'Safe Read-Only Analysis'}</span>
            </span>
          </div>
        </div>

        <GeminiConnectionPanel lang={lang} />

        {/* Core Strategy Intelligence Center Workspace View */}
        <StrategyIntelligenceCenterView lang={lang} />
      </main>

      {/* Institutional Dark Footer */}
      <footer className="w-full border-t border-[#141F33] bg-[#070C16] py-4 px-4 sm:px-8 text-center text-xs text-slate-500 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2 mx-auto sm:mx-0">
          <span className="font-semibold text-slate-400">SCALPINGDZ QUANT INTELLIGENCE</span>
          <span>·</span>
          <span>{isAr ? 'الإصدار المؤسساتي المستقل' : 'Institutional Standalone Edition'}</span>
        </div>
        <div className="text-[11px] text-slate-500 mx-auto sm:mx-0">
          {isAr
            ? 'جميع البيانات مقروءة حسابياً من الشموع المغلقة وفق قواعد المحركات الأصلية.'
            : 'All data is computed mathematically from closed candles following original engine rules.'}
        </div>
      </footer>
    </div>
  );
};
