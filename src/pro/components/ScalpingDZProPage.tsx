import React, { useMemo, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  Bell,
  BellOff,
  CheckCircle2,
  Compass,
  Eye,
  Flame,
  Globe,
  Layers3,
  LogOut,
  Play,
  RefreshCw,
  Search,
  Send,
  ShieldAlert,
  ShieldCheck,
  Sliders,
  Wallet,
  XCircle,
} from 'lucide-react';
import { DEFAULT_PRO_OPERATIONS_CONFIG } from '../../engine/defaultSettings.ts';
import type { PlatformStrategy } from '../../engine/platformTypes.ts';
import type { ProOpportunityGrade } from '../../engine/proInsights.ts';
import { buildProInsightsSnapshot } from '../../engine/proInsights.ts';
import type { ProNotificationEvent } from '../../engine/proNotifications.ts';
import type {
  AlertLogEntry,
  BtcRegimeSnapshot,
  ConnectionDiagnostics,
  Language,
  PaperPortfolioStats,
  PaperTradePosition,
  ScannerSettings,
  SignalHistoryEntry,
  UnifiedScanResult,
} from '../../engine/types.ts';
import { ALERT_CATEGORY_TOKENS, GRADE_OPERATIONS_TOKENS } from '../styles/operationsTokens.ts';
import { ProLiveTicker } from './ProLiveTicker.tsx';
import { ProSectionHub } from './ProSectionHub.tsx';
import { ProUnifiedSignalCard } from './ProUnifiedSignalCard.tsx';
import { ProVisualAnalytics } from './ProVisualAnalytics.tsx';

interface ScalpingDZProPageProps {
  results: UnifiedScanResult[];
  btcRegime: BtcRegimeSnapshot | null;
  lang: Language;
  settings?: ScannerSettings | null;
  platformStrategies?: PlatformStrategy[];
  paperStats?: PaperPortfolioStats | null;
  paperPositions?: PaperTradePosition[];
  diagnostics?: ConnectionDiagnostics | null;
  alerts?: AlertLogEntry[];
  signalHistory?: SignalHistoryEntry[];
  alertsCount?: number;
  notifications?: ProNotificationEvent[];
  unreadNotificationsCount?: number;
  notificationsMuted?: boolean;
  scanRunning?: boolean;
  onInspectSymbol?: (symbol: string) => void;
  onOpenNotificationCenter?: () => void;
  onOpenVisualConfig?: () => void;
  onToggleNotificationsMute?: () => void;
  onRetryTelegram?: (event: ProNotificationEvent) => void;
  onTriggerScan?: () => void;
  onToggleLang?: () => void;
  onToggleTheme?: () => void;
  onNavigate: (path: string) => void;
  onLogout: () => void;
}

const fmtUsdCompact = (value: number) => {
  if (!Number.isFinite(value) || value <= 0) return '—';
  if (value >= 1_000_000_000) return `$${(value / 1_000_000_000).toFixed(2)}B`;
  if (value >= 1_000_000) return `$${(value / 1_000_000).toFixed(2)}M`;
  return `$${(value / 1_000).toFixed(0)}K`;
};

const fmtPrice = (value: number) => {
  if (!Number.isFinite(value) || value <= 0) return '—';
  if (value >= 1000) return `$${value.toLocaleString('en-US', { maximumFractionDigits: 2 })}`;
  return value >= 1 ? `$${value.toFixed(4)}` : `$${value.toFixed(6)}`;
};

export const ScalpingDZProPage: React.FC<ScalpingDZProPageProps> = ({
  results,
  btcRegime,
  lang: propLang,
  settings,
  platformStrategies,
  paperStats,
  paperPositions = [],
  diagnostics,
  alerts = [],
  signalHistory = [],
  alertsCount,
  notifications = [],
  unreadNotificationsCount = 0,
  notificationsMuted = false,
  scanRunning = false,
  onInspectSymbol,
  onOpenNotificationCenter,
  onOpenVisualConfig,
  onToggleNotificationsMute,
  onRetryTelegram,
  onTriggerScan,
  onToggleLang,
  onNavigate,
  onLogout,
}) => {
  const [localLang, setLocalLang] = useState<Language>(propLang);
  const lang = onToggleLang ? propLang : localLang;
  const ar = lang === 'ar';
  const [query, setQuery] = useState('');
  const [gradeFilter, setGradeFilter] = useState<'ALL' | ProOpportunityGrade>('ALL');
  const [sortBy, setSortBy] = useState<'grade' | 'score' | 'volume' | 'aligned'>('grade');

  const visualConfig = settings?.proOperationsConfig || DEFAULT_PRO_OPERATIONS_CONFIG;
  const reducedMotion = visualConfig.motionPreference === 'reduced';
  const isDense = visualConfig.layoutDensity === 'dense';

  const snapshot = useMemo(
    () => buildProInsightsSnapshot(results, btcRegime, { platformStrategies, settings }),
    [results, btcRegime, platformStrategies, settings]
  );

  const openPaperSymbols = useMemo(
    () =>
      new Set(
        paperPositions
          .filter((p) => p.executionMode !== 'live_binance' && ['open', 'tp1_partial', 'tp2_partial'].includes(p.status))
          .map((p) => p.symbol)
      ),
    [paperPositions]
  );

  const filteredItems = useMemo(() => {
    const q = query.trim().toUpperCase();
    const list = snapshot.items.filter((item) => {
      if (q && !item.symbol.includes(q)) return false;
      if (gradeFilter !== 'ALL' && item.grade !== gradeFilter) return false;
      return true;
    });
    if (sortBy === 'grade') return list;
    return [...list].sort((a, b) =>
      sortBy === 'volume'
        ? b.quoteVolume - a.quoteVolume
        : sortBy === 'aligned'
          ? b.alignedStrategies.length - a.alignedStrategies.length
          : b.compositeScore - a.compositeScore
    );
  }, [snapshot.items, query, gradeFilter, sortBy]);

  const activeRegistryCount = snapshot.registry.filter((s) => s.status === 'ACTIVE').length;
  const testingRegistryCount = snapshot.registry.filter((s) => s.status === 'TESTING').length;
  const feedConnected = diagnostics ? diagnostics.binanceRestConnected && !diagnostics.lastApiError : true;
  const tgEnabled = Boolean(settings?.telegram?.enabled && diagnostics?.telegramTokenConfigured);
  const tgSentCount = alerts.filter((a) => a.telegramSent).length;
  const tgFailCount = alerts.filter((a) => !a.telegramSent && a.errorMessage).length;
  const activeOpportunitiesCount =
    snapshot.gradeCounts.A + snapshot.gradeCounts.B + snapshot.gradeCounts.C;

  const btcItem = results.find((r) => r.symbol === 'BTCUSDT');
  const btcPrice = btcItem?.price ?? btcRegime?.btcPrice ?? 0;

  const inspectCoin = (symbol: string) => {
    if (onInspectSymbol) {
      onInspectSymbol(symbol);
    } else {
      onNavigate('/pro/intelligence');
    }
  };

  const toggleLanguage = () => {
    if (onToggleLang) onToggleLang();
    else setLocalLang((prev) => (prev === 'ar' ? 'en' : 'ar'));
  };

  const effectiveAlertsBadge = unreadNotificationsCount || alertsCount || 0;

  return (
    <div dir={ar ? 'rtl' : 'ltr'} className="ops-room-shell min-h-screen text-slate-100">
      {/* A. Top Command Bar */}
      <header className="sticky top-0 z-30 border-b border-[#1A2740] bg-[#060B16]/95 px-3 py-3 backdrop-blur-md sm:px-6 lg:px-8">
        <div className="mx-auto flex max-w-[1780px] flex-wrap items-center justify-between gap-3">
          {/* Identity & Live Telemetry Status */}
          <div className="flex min-w-0 items-center gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-emerald-400/35 bg-emerald-500/10 text-emerald-300">
              <Layers3 className="h-5 w-5" />
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-sm font-black tracking-tight text-white sm:text-base whitespace-nowrap">
                  ScalpingDZ <span className="text-emerald-400">PRO</span>
                </h1>
                <span className="inline-flex items-center gap-1.5 font-mono text-[10px] font-bold text-cyan-300 whitespace-nowrap">
                  <span
                    className={`h-1.5 w-1.5 rounded-full ${
                      feedConnected ? 'bg-emerald-400' : 'bg-amber-400'
                    }`}
                  />
                  {snapshot.dataSource}
                </span>
                <span className="hidden font-mono text-[10px] text-slate-400 md:inline">
                  {activeRegistryCount}/{snapshot.registry.length} {ar ? 'محرك نشط' : 'Engines'}
                </span>
                <span
                  className={`hidden font-mono text-[10px] md:inline ${
                    tgEnabled ? 'text-emerald-300' : 'text-slate-500'
                  }`}
                >
                  TG:{tgEnabled ? (ar ? 'متصل' : 'ON') : ar ? 'متوقف' : 'OFF'}
                </span>
                {snapshot.isStale && snapshot.totalAnalyzed > 0 && (
                  <span className="font-mono text-[10px] font-bold text-amber-300">
                    {ar ? 'تحديث متأخر' : 'STALE'}
                  </span>
                )}
              </div>
              <p className="truncate text-[11px] text-slate-400">
                {ar
                  ? 'غرفة العمليات المؤسسية — قراءة لقطة السوق الموحدة وتصنيف الفرص الفوري'
                  : 'Elite Financial Operations Room — Unified Market Surveillance & Strategy Telemetry'}
              </p>
            </div>
          </div>

          {/* Search & Actions Cluster */}
          <div className="flex flex-wrap items-center gap-2">
            <label className="relative hidden md:block">
              <Search className="pointer-events-none absolute start-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-500" />
              <input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder={ar ? 'بحث سريع (SOL, BTC)...' : 'Quick search...'}
                className="w-44 rounded-lg border border-[#1A2740] bg-[#081020] py-1.5 ps-8 pe-3 font-mono text-[11px] text-white outline-none focus:border-cyan-400/60"
              />
            </label>

            {onTriggerScan && (
              <button
                type="button"
                onClick={onTriggerScan}
                disabled={scanRunning}
                className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-400/40 bg-emerald-500/15 px-3 py-1.5 text-[11px] font-bold text-emerald-200 hover:bg-emerald-500/25 disabled:opacity-60 whitespace-nowrap"
              >
                {scanRunning ? (
                  <RefreshCw className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Play className="h-3.5 w-3.5" />
                )}
                <span>{scanRunning ? (ar ? 'جاري المسح' : 'Scanning') : ar ? 'مسح فوري' : 'Scan'}</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => (onOpenNotificationCenter ? onOpenNotificationCenter() : onNavigate('/pro/system'))}
              className="relative inline-flex items-center gap-1.5 rounded-lg border border-[#1A2740] bg-[#0A1324] px-2.5 py-1.5 text-[11px] text-slate-200 hover:border-cyan-400/40 whitespace-nowrap"
              title={ar ? 'مركز الإشعارات' : 'Notification Center'}
            >
              <Bell className="h-3.5 w-3.5 text-cyan-300" />
              <span className="font-mono tabular-nums">{effectiveAlertsBadge}</span>
            </button>

            {onToggleNotificationsMute && (
              <button
                type="button"
                onClick={onToggleNotificationsMute}
                aria-label={notificationsMuted ? (ar ? 'تفعيل التنبيهات' : 'Unmute alerts') : ar ? 'كتم التنبيهات' : 'Mute alerts'}
                className={`rounded-lg border p-1.5 ${
                  notificationsMuted
                    ? 'border-amber-400/40 bg-amber-500/15 text-amber-200'
                    : 'border-[#1A2740] bg-[#0A1324] text-slate-300 hover:text-white'
                }`}
              >
                {notificationsMuted ? <BellOff className="h-3.5 w-3.5" /> : <Bell className="h-3.5 w-3.5" />}
              </button>
            )}

            {onOpenVisualConfig && (
              <button
                type="button"
                onClick={onOpenVisualConfig}
                aria-label={ar ? 'تفضيلات العرض والتنبيهات' : 'Visual Preferences'}
                className="inline-flex items-center gap-1 rounded-lg border border-[#1A2740] bg-[#0A1324] px-2.5 py-1.5 text-[11px] text-slate-200 hover:border-cyan-400/40 whitespace-nowrap"
              >
                <Sliders className="h-3.5 w-3.5 text-cyan-300" />
                <span className="hidden sm:inline">{ar ? 'التخصيص' : 'Prefs'}</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => onNavigate('/scanner')}
              className="rounded-lg border border-[#1A2740] bg-[#0A1324] px-2.5 py-1.5 text-[11px] font-semibold text-slate-200 hover:border-slate-500 whitespace-nowrap"
            >
              {ar ? 'الكلاسيكية' : 'Classic UI'}
            </button>

            <button
              type="button"
              onClick={toggleLanguage}
              className="inline-flex items-center gap-1 rounded-lg border border-[#1A2740] bg-[#0A1324] px-2.5 py-1.5 text-[11px] text-slate-200 whitespace-nowrap"
            >
              <Globe className="h-3.5 w-3.5 text-blue-400" />
              <span>{ar ? 'EN' : 'AR'}</span>
            </button>

            <button
              type="button"
              onClick={onLogout}
              aria-label={ar ? 'تسجيل الخروج' : 'Sign out'}
              className="rounded-lg border border-[#1A2740] bg-[#0A1324] p-1.5 text-slate-300 hover:text-rose-300"
            >
              <LogOut className="h-4 w-4" />
            </button>
          </div>
        </div>
      </header>

      <main className={`mx-auto max-w-[1780px] ${isDense ? 'space-y-3 p-3 sm:p-4' : 'space-y-5 p-3 sm:p-5 lg:p-6'}`}>
        {/* Global Risk / Market Warning Strip */}
        {snapshot.marketWarningsAr.length > 0 && (
          <div className="flex flex-wrap items-center gap-2 rounded-xl border border-amber-500/40 bg-amber-950/30 px-4 py-2.5 text-xs text-amber-200">
            <AlertTriangle className="h-4 w-4 shrink-0" />
            <span>{(ar ? snapshot.marketWarningsAr : snapshot.marketWarningsEn).join(' · ')}</span>
          </div>
        )}

        {/* B. Market Overview Strip (7 Real Live KPIs) */}
        <section className="grid grid-cols-2 gap-2.5 md:grid-cols-4 xl:grid-cols-7">
          <article className="ops-panel rounded-xl px-3.5 py-3">
            <div className="text-[10px] text-slate-400">{ar ? 'البيتكوين وسياقه' : 'BTC Price & Regime'}</div>
            <div className="mt-1 font-mono tabular-nums text-sm font-black text-white">
              {btcPrice > 0 ? fmtPrice(btcPrice) : '—'}
            </div>
            <div className="mt-0.5 truncate text-[10px] text-cyan-300">
              {ar ? snapshot.btcContext.labelAr : snapshot.btcContext.labelEn}
            </div>
          </article>

          <article className="ops-panel rounded-xl px-3.5 py-3">
            <div className="text-[10px] text-slate-400">{ar ? 'الأزواج المراقبة' : 'Monitored Pairs'}</div>
            <div className="mt-1 font-mono tabular-nums text-sm font-black text-white">
              {snapshot.totalAnalyzed}
            </div>
            <div className="mt-0.5 text-[10px] text-slate-400">
              {snapshot.liquidityQualifiedCount} {ar ? 'بسيولة ≥ $1M' : '≥ $1M Vol'}
            </div>
          </article>

          <article className="ops-panel rounded-xl px-3.5 py-3">
            <div className="text-[10px] text-slate-400">{ar ? 'الفرص النشطة (A/B/C)' : 'Active Setups'}</div>
            <div className="mt-1 font-mono tabular-nums text-sm font-black text-blue-300">
              {activeOpportunitiesCount}
            </div>
            <div className="mt-0.5 font-mono text-[10px] text-slate-400">
              B:{snapshot.gradeCounts.B} · C:{snapshot.gradeCounts.C}
            </div>
          </article>

          <article className="ops-panel rounded-xl px-3.5 py-3 border-emerald-500/35">
            <div className="text-[10px] text-emerald-300/80">{ar ? 'فرص النخبة (Grade A)' : 'A-Grade Priority'}</div>
            <div className="mt-1 font-mono tabular-nums text-sm font-black text-emerald-300">
              {snapshot.gradeCounts.A}
            </div>
            <div className="mt-0.5 text-[10px] text-slate-400">
              {ar ? 'أعلى توافق وسيولة' : 'Highest alignment'}
            </div>
          </article>

          <article className="ops-panel rounded-xl px-3.5 py-3">
            <div className="text-[10px] text-slate-400">{ar ? 'أحداث سيولة غير معتادة' : 'Unusual Volume'}</div>
            <div className="mt-1 flex items-center gap-1.5 font-mono tabular-nums text-sm font-black text-amber-300">
              <Flame className="h-3.5 w-3.5" />
              <span>{snapshot.unusualVolumeCount}</span>
            </div>
            <div className="mt-0.5 text-[10px] text-slate-400">
              {ar ? 'قفزات حجم مرصودة' : 'Observed spikes'}
            </div>
          </article>

          <article className="ops-panel rounded-xl px-3.5 py-3">
            <div className="text-[10px] text-slate-400">{ar ? 'المحفظة الورقية' : 'Paper Wallet'}</div>
            <div className="mt-1 font-mono tabular-nums text-sm font-black text-emerald-300">
              {paperStats ? fmtUsdCompact(paperStats.totalEquityUsd) : '—'}
            </div>
            <div className="mt-0.5 font-mono text-[10px] text-slate-400">
              {paperStats ? `${paperStats.winRatePct.toFixed(0)}% Win · ${paperStats.openPositionsCount} Open` : ar ? 'محاكاة فقط' : 'Simulation only'}
            </div>
          </article>

          <article className="ops-panel rounded-xl px-3.5 py-3">
            <div className="text-[10px] text-slate-400">{ar ? 'صحة الماسح وآخر مسح' : 'Scanner Health'}</div>
            <div className="mt-1 flex items-center gap-1.5 font-mono text-sm font-black">
              {feedConnected ? (
                <CheckCircle2 className="h-3.5 w-3.5 text-emerald-300" />
              ) : (
                <XCircle className="h-3.5 w-3.5 text-rose-400" />
              )}
              <span className={feedConnected ? 'text-emerald-300' : 'text-rose-300'}>
                {feedConnected ? (ar ? 'سليم' : 'HEALTHY') : ar ? 'تحذير' : 'WARN'}
              </span>
            </div>
            <div className="mt-0.5 font-mono tabular-nums text-[10px] text-slate-400">
              {snapshot.lastScanUpdatedAt
                ? new Date(snapshot.lastScanUpdatedAt).toLocaleTimeString([], {
                    hour: '2-digit',
                    minute: '2-digit',
                  })
                : '—'}
            </div>
          </article>
        </section>

        {/* C. Hero Operations Panel */}
        <section className="ops-panel rounded-2xl p-4 sm:p-5">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="space-y-1.5">
              <div className="flex flex-wrap items-center gap-2 text-[11px] font-bold text-cyan-300">
                <ShieldCheck className="h-4 w-4" />
                <span>{ar ? 'نظام الرصد العام والمحاكاة الافتراضية' : 'PUBLIC MARKET FEED · PAPER SIMULATION MODE'}</span>
                <span aria-hidden="true">·</span>
                <span className="font-mono text-slate-300">
                  {activeRegistryCount} ACTIVE / {testingRegistryCount} TESTING
                </span>
              </div>
              <h2 className="text-lg font-black text-white sm:text-xl text-balance">
                {ar
                  ? `وضع السوق: ${snapshot.btcContext.labelAr} (${activeOpportunitiesCount} فرصة مؤهلة من أصل ${snapshot.totalAnalyzed})`
                  : `Market Regime: ${snapshot.btcContext.labelEn} (${activeOpportunitiesCount} qualified out of ${snapshot.totalAnalyzed} pairs)`}
              </h2>
              <div className="flex flex-wrap items-center gap-3 font-mono tabular-nums text-xs text-slate-300">
                <span>
                  BTC 5m:{' '}
                  <b className={snapshot.btcContext.change5mPct >= 0 ? 'text-emerald-300' : 'text-rose-300'}>
                    {snapshot.btcContext.trend5m} ({snapshot.btcContext.change5mPct >= 0 ? '+' : ''}
                    {snapshot.btcContext.change5mPct}%)
                  </b>
                </span>
                <span aria-hidden="true">·</span>
                <span>
                  15m: <b className="text-cyan-200">{snapshot.btcContext.trend15m}</b>
                </span>
                <span aria-hidden="true">·</span>
                <span>
                  1h: <b className="text-blue-300">{snapshot.btcContext.trend1h}</b>
                </span>
                <span aria-hidden="true">·</span>
                <span>
                  {ar ? 'مرفوض بالبوابات:' : 'Gate Rejected:'}{' '}
                  <b className="text-rose-300">{snapshot.gradeCounts.REJECT}</b>
                </span>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => onNavigate('/pro/opportunities')}
                className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-500 px-3.5 py-2 text-xs font-bold text-[#050912] hover:bg-emerald-400 whitespace-nowrap"
              >
                <Compass className="h-4 w-4" />
                <span>{ar ? 'مركز الفرص الكامل' : 'All Opportunities'}</span>
              </button>
              <button
                type="button"
                onClick={() => onNavigate('/pro/paper')}
                className="inline-flex items-center gap-1.5 rounded-lg border border-blue-400/40 bg-blue-500/15 px-3 py-2 text-xs font-bold text-blue-200 hover:bg-blue-500/25 whitespace-nowrap"
              >
                <Wallet className="h-4 w-4" />
                <span>{ar ? 'المحاكاة الورقية' : 'Paper Wallet'}</span>
              </button>
              <button
                type="button"
                onClick={() => onNavigate('/pro/quant')}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[#1A2740] bg-[#0A1324] px-3 py-2 text-xs font-semibold text-slate-200 hover:border-cyan-400/40 whitespace-nowrap"
              >
                <Activity className="h-4 w-4 text-cyan-300" />
                <span>{ar ? 'تحليل Quant 5Q' : '5Q Quant'}</span>
              </button>
            </div>
          </div>
        </section>

        {/* Live Signal Activity Ticker */}
        {visualConfig.showLiveTicker !== false && (
          <ProLiveTicker
            snapshot={snapshot}
            recentEvents={notifications}
            lang={lang}
            reducedMotion={reducedMotion}
            onInspectSymbol={inspectCoin}
          />
        )}

        {/* D. 3-Column Operations Workspace Grid */}
        <section className={`grid grid-cols-1 lg:grid-cols-12 ${isDense ? 'gap-3' : 'gap-4'}`}>
          {/* LEFT COLUMN (3 cols): Engine Health + Visual Analytics */}
          <div className="space-y-3 lg:col-span-3">
            <article className="ops-panel rounded-2xl p-4 space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-bold text-white">
                  {ar ? 'حالة المحركات الموحدة (12)' : 'Unified Strategy Engines (12)'}
                </h3>
                <button
                  type="button"
                  onClick={() => onNavigate('/pro/strategies')}
                  className="text-[11px] font-semibold text-cyan-300 hover:underline"
                >
                  {ar ? 'إدارة' : 'Manage'}
                </button>
              </div>
              <div className="space-y-1.5">
                {snapshot.registry.slice(0, 8).map((st) => (
                  <div
                    key={st.id}
                    className="flex items-center justify-between gap-2 border-b border-[#1A2740]/60 pb-1.5 text-[11px] last:border-b-0 last:pb-0"
                  >
                    <span className="truncate text-slate-200">
                      {ar ? st.nameAr : st.nameEn}
                    </span>
                    <span
                      className={`font-mono text-[10px] font-bold ${
                        st.status === 'ACTIVE'
                          ? 'text-emerald-300'
                          : st.status === 'TESTING'
                            ? 'text-amber-300'
                            : 'text-slate-500'
                      }`}
                    >
                      {st.status}
                    </span>
                  </div>
                ))}
              </div>
            </article>

            <ProVisualAnalytics
              snapshot={snapshot}
              paperPositions={paperPositions}
              lang={lang}
            />
          </div>

          {/* CENTER COLUMN (6 cols): Opportunity Stream & Unified Ledger */}
          <div className="space-y-4 lg:col-span-6">
            {/* Top 3 High-Priority Opportunity Cards */}
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="text-sm font-black text-white">
                    {ar ? 'أولوية الفرص الموحدة الآن' : 'Priority Intelligence Signals'}
                  </h2>
                  <p className="text-[11px] text-slate-400">
                    {ar
                      ? 'متطابقة لحظياً مع بطاقات الواجهة الكلاسيكية وتنبيهات Telegram.'
                      : 'Synchronized with Classic ProSummaryPanel and Telegram 3-layer alerts.'}
                  </p>
                </div>
                <span className="font-mono text-[11px] text-cyan-300">
                  {snapshot.top3.length > 0
                    ? `${snapshot.top3.length} ${ar ? 'مختارة' : 'featured'}`
                    : ar
                      ? 'قيد الرصد'
                      : 'Monitoring'}
                </span>
              </div>

              {snapshot.top3.length > 0 ? (
                <div className="space-y-3">
                  {snapshot.top3.map((insight) => (
                    <ProUnifiedSignalCard
                      key={insight.symbol}
                      insight={insight}
                      lang={lang}
                      density={visualConfig.cardDensity}
                      visibleMetrics={visualConfig.visibleCardMetrics}
                      alreadyOpenPaper={openPaperSymbols.has(insight.symbol)}
                      onInspect={inspectCoin}
                    />
                  ))}
                </div>
              ) : (
                <div className="ops-panel rounded-2xl border-dashed p-8 text-center text-xs text-slate-400">
                  {ar
                    ? 'لا توجد فرص A/B/C مؤهلة حالياً — التزم بالانضباط وانتظر اكتمال شروط السيولة والتوافق.'
                    : 'No A/B/C setups pass all institutional liquidity and alignment gates in the current snapshot.'}
                </div>
              )}
            </div>

            {/* Filterable Unified Opportunity Ledger */}
            <article className="ops-panel rounded-2xl p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-sm font-bold text-white">
                  {ar ? 'جدول الفرص والمراقبة الموحد' : 'Unified Surveillance Ledger'}
                </h3>
                <div className="flex flex-wrap items-center gap-1.5">
                  {(['ALL', 'A', 'B', 'C', 'REJECT'] as const).map((g) => (
                    <button
                      key={g}
                      type="button"
                      onClick={() => setGradeFilter(g)}
                      className={`rounded-lg border px-2 py-1 font-mono text-[11px] font-bold ${
                        gradeFilter === g
                          ? 'border-cyan-400/50 bg-cyan-400/15 text-cyan-200'
                          : 'border-[#1A2740] bg-[#060B16] text-slate-400 hover:text-white'
                      }`}
                    >
                      {g === 'ALL' ? (ar ? 'الكل' : 'ALL') : `${g} (${snapshot.gradeCounts[g]})`}
                    </button>
                  ))}
                  <select
                    value={sortBy}
                    onChange={(e) => setSortBy(e.target.value as typeof sortBy)}
                    className="rounded-lg border border-[#1A2740] bg-[#060B16] px-2 py-1 text-[11px] text-slate-200"
                  >
                    <option value="grade">{ar ? 'الفئة' : 'Grade'}</option>
                    <option value="score">{ar ? 'الدرجة' : 'Score'}</option>
                    <option value="volume">{ar ? 'السيولة' : 'Volume'}</option>
                    <option value="aligned">{ar ? 'التوافق' : 'Aligned'}</option>
                  </select>
                </div>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full min-w-[680px] text-start text-xs">
                  <thead className="border-b border-[#1A2740] text-[10px] text-slate-400">
                    <tr>
                      <th className="py-2 pe-2">{ar ? 'العملة' : 'Pair'}</th>
                      <th className="py-2 pe-2">{ar ? 'الفئة' : 'Grade'}</th>
                      <th className="py-2 pe-2">{ar ? 'الدرجة' : 'Score'}</th>
                      <th className="py-2 pe-2">{ar ? 'التوافق' : 'Votes'}</th>
                      <th className="py-2 pe-2">{ar ? 'السعر / 24س' : 'Price / 24h'}</th>
                      <th className="py-2 pe-2">{ar ? 'الحالة' : 'Status'}</th>
                      <th className="py-2">{ar ? 'فحص' : 'Inspect'}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#1A2740]/60">
                    {filteredItems.slice(0, 40).map((item) => {
                      const tok = GRADE_OPERATIONS_TOKENS[item.grade];
                      return (
                        <tr key={item.symbol} className="hover:bg-[#0D182C]/80">
                          <td className="py-2 pe-2 font-mono font-bold text-white">
                            {item.symbol}
                            <span className="ms-1 text-[10px] text-slate-500">{item.primaryTimeframe}</span>
                          </td>
                          <td className="py-2 pe-2">
                            <span className={`font-mono font-black ${tok.text}`}>{item.grade}</span>
                          </td>
                          <td className="py-2 pe-2 font-mono tabular-nums font-bold text-white">
                            {item.compositeScore}
                          </td>
                          <td className="py-2 pe-2 font-mono tabular-nums">
                            <span className="text-emerald-300">+{item.alignedStrategies.length}</span>
                            {' / '}
                            <span className="text-purple-300">!{item.conflictingStrategies.length}</span>
                          </td>
                          <td className="py-2 pe-2 font-mono tabular-nums">
                            <span className="text-slate-200">{fmtPrice(item.price)}</span>{' '}
                            <span
                              className={`text-[10px] ${
                                item.priceChangePercent >= 0 ? 'text-emerald-300' : 'text-rose-400'
                              }`}
                            >
                              {item.priceChangePercent >= 0 ? '+' : ''}
                              {item.priceChangePercent.toFixed(2)}%
                            </span>
                          </td>
                          <td className="max-w-[180px] truncate py-2 pe-2 text-[11px] text-slate-400">
                            {item.grade === 'REJECT'
                              ? (ar ? item.rejectionReasonsAr[0] : item.rejectionReasonsEn[0]) || '—'
                              : ar
                                ? item.lifecycleStageAr
                                : item.lifecycleStageEn}
                          </td>
                          <td className="py-2">
                            <button
                              type="button"
                              onClick={() => inspectCoin(item.symbol)}
                              className="inline-flex items-center gap-1 rounded border border-cyan-400/35 bg-cyan-400/10 px-2 py-1 text-[11px] font-semibold text-cyan-200 hover:bg-cyan-400/20"
                            >
                              <Eye className="h-3 w-3" />
                              <span>{ar ? 'فتح' : 'Open'}</span>
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
                {filteredItems.length === 0 && (
                  <div className="p-6 text-center text-xs text-slate-500">
                    {ar ? 'لا توجد عملات مطابقة للبحث الحالي.' : 'No symbols match the current filter.'}
                  </div>
                )}
              </div>
            </article>
          </div>

          {/* RIGHT COLUMN (3 cols): Live Alerts, Telegram Delivery Status & Event Timeline */}
          <div className="space-y-3 lg:col-span-3">
            {/* Telegram Delivery Telemetry */}
            <article className="ops-panel rounded-2xl p-4 space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="flex items-center gap-2 text-xs font-bold text-white">
                  <Send className="h-4 w-4 text-cyan-300" />
                  <span>{ar ? 'حالة توصيل Telegram' : 'Telegram Delivery Status'}</span>
                </h3>
                <button
                  type="button"
                  onClick={() => onNavigate('/pro/system')}
                  className="text-[11px] font-semibold text-cyan-300 hover:underline"
                >
                  {ar ? 'السجل' : 'Logs'}
                </button>
              </div>
              <div className="grid grid-cols-2 gap-2 font-mono tabular-nums text-xs">
                <div className="rounded-xl border border-emerald-500/25 bg-emerald-500/10 px-3 py-2">
                  <div className="text-[10px] text-emerald-300/80">{ar ? 'تم التسليم' : 'Delivered'}</div>
                  <div className="mt-0.5 text-base font-black text-emerald-300">{tgSentCount}</div>
                </div>
                <div className="rounded-xl border border-rose-500/25 bg-rose-500/10 px-3 py-2">
                  <div className="text-[10px] text-rose-300/80">{ar ? 'فشل التسليم' : 'Failed'}</div>
                  <div className="mt-0.5 text-base font-black text-rose-300">{tgFailCount}</div>
                </div>
              </div>
              <div className="text-[11px] text-slate-400">
                {diagnostics?.telegramTokenConfigured
                  ? settings?.telegram?.enabled
                    ? ar
                      ? 'البوت متصل ومهيأ لإرسال إشعارات 3 طبقات.'
                      : 'Bot token configured server-side; 3-layer dispatch active.'
                    : ar
                      ? 'الإرسال التلقائي متوقف مؤقتاً من الإعدادات.'
                      : 'Automatic dispatch is currently paused.'
                  : ar
                    ? 'قم بضبط توكن بوت Telegram في مركز النظام.'
                    : 'Configure Telegram Bot Token on server in System Health.'}
              </div>
            </article>

            {/* Real-Time Event Feed */}
            <article className="ops-panel rounded-2xl p-4 space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="flex items-center gap-2 text-xs font-bold text-white">
                  <Bell className="h-4 w-4 text-emerald-300" />
                  <span>{ar ? 'سجل الأحداث المباشر' : 'Live Event Feed'}</span>
                </h3>
                {onOpenNotificationCenter && (
                  <button
                    type="button"
                    onClick={onOpenNotificationCenter}
                    className="text-[11px] font-semibold text-cyan-300 hover:underline"
                  >
                    {ar ? 'فتح المركز' : 'Open All'}
                  </button>
                )}
              </div>

              {notifications.length === 0 && alerts.length === 0 ? (
                <div className="rounded-xl border border-dashed border-[#1A2740] p-4 text-center text-[11px] text-slate-500">
                  {ar
                    ? 'لا توجد أحداث مسجلة بعد — تظهر تحولات الفرص ورسائل Telegram هنا تلقائياً.'
                    : 'No transition events recorded yet — real signal changes and Telegram logs appear here.'}
                </div>
              ) : (
                <div className="space-y-2 max-h-[360px] overflow-y-auto pe-1">
                  {notifications.slice(0, 8).map((ev) => {
                    const tok = ALERT_CATEGORY_TOKENS[ev.category];
                    return (
                      <div
                        key={ev.id}
                        className={`rounded-xl border p-2.5 text-[11px] ${tok.surfaceClass} ${tok.borderClass}`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className={`font-bold ${tok.textClass} truncate`}>
                            {ev.symbol} · {ar ? tok.titleAr : tok.titleEn}
                          </span>
                          <span className="shrink-0 font-mono text-[10px] text-slate-500">
                            {new Date(ev.createdAt).toLocaleTimeString([], {
                              hour: '2-digit',
                              minute: '2-digit',
                            })}
                          </span>
                        </div>
                        <div className="mt-1 text-slate-300">{ar ? ev.statusAr : ev.statusEn}</div>
                        {(ev.canInspect || ev.canRetryTelegram) && (
                          <div className="mt-1.5 flex items-center gap-2">
                            {ev.canInspect && (
                              <button
                                type="button"
                                onClick={() => inspectCoin(ev.symbol)}
                                className="text-[10px] font-bold text-cyan-300 hover:underline"
                              >
                                {ar ? 'فحص العملة' : 'Inspect'}
                              </button>
                            )}
                            {ev.canRetryTelegram && onRetryTelegram && (
                              <button
                                type="button"
                                onClick={() => onRetryTelegram(ev)}
                                className="text-[10px] font-bold text-rose-300 hover:underline"
                              >
                                {ar ? 'إعادة الإرسال' : 'Retry'}
                              </button>
                            )}
                          </div>
                        )}
                      </div>
                    );
                  })}

                  {notifications.length === 0 &&
                    alerts.slice(0, 6).map((al) => (
                      <div
                        key={al.id}
                        className="rounded-xl border border-[#1A2740] bg-[#070E1C] p-2.5 text-[11px]"
                      >
                        <div className="flex items-center justify-between">
                          <span className="font-mono font-bold text-white">{al.symbol}</span>
                          <span
                            className={`font-mono text-[10px] ${
                              al.telegramSent ? 'text-emerald-300' : 'text-rose-300'
                            }`}
                          >
                            {al.telegramSent ? 'TG OK' : al.errorMessage ? 'TG FAIL' : 'LOGGED'}
                          </span>
                        </div>
                        <div className="mt-0.5 text-slate-400 truncate">{al.statusAtAlert}</div>
                      </div>
                    ))}
                </div>
              )}
            </article>

            {/* Recent Signal Stage Changes */}
            <article className="ops-panel rounded-2xl p-4 space-y-2.5">
              <div className="flex items-center justify-between">
                <h3 className="flex items-center gap-2 text-xs font-bold text-white">
                  <ShieldAlert className="h-4 w-4 text-purple-300" />
                  <span>{ar ? 'خط زمن تحولات السوق' : 'Signal Transition Timeline'}</span>
                </h3>
                <span className="font-mono text-[10px] text-slate-400">{signalHistory.length}</span>
              </div>
              {signalHistory.length === 0 ? (
                <div className="text-[11px] text-slate-500">
                  {ar ? 'لم تسجل تغيرات مرحلة بعد.' : 'No stage transitions recorded yet.'}
                </div>
              ) : (
                <div className="space-y-1.5 max-h-48 overflow-y-auto text-[11px]">
                  {signalHistory.slice(0, 6).map((sh) => (
                    <button
                      key={sh.id}
                      type="button"
                      onClick={() => inspectCoin(sh.symbol)}
                      className="flex w-full items-center justify-between gap-2 rounded-lg border border-[#1A2740]/70 bg-[#060C18] px-2.5 py-1.5 text-start hover:border-cyan-400/40"
                    >
                      <span className="truncate font-mono text-white">
                        {sh.symbol}{' '}
                        <span className="font-sans text-slate-400">
                          {sh.previousStatus ? `${sh.previousStatus} → ` : ''}
                          {sh.status}
                        </span>
                      </span>
                      <span className="shrink-0 font-mono text-[10px] text-cyan-300">{sh.score}</span>
                    </button>
                  ))}
                </div>
              )}
            </article>
          </div>
        </section>

        {/* Connected PRO Modules Hub */}
        <ProSectionHub lang={lang} onNavigate={onNavigate} />
      </main>
    </div>
  );
};
