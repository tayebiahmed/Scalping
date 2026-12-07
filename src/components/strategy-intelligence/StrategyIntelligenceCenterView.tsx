import React, { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  BarChart3,
  BellRing,
  BookOpen,
  BookOpenCheck,
  Database,
  Eye,
  GitCommitHorizontal,
  Layers,
  LayoutDashboard,
  Lock,
  Moon,
  RefreshCw,
  Sparkles,
  Sun,
} from 'lucide-react';
import type {
  CandidateTier,
  CenterLifecycleStage,
  CenterSnapshotDto,
  SymbolDeepAnalysisDto,
  ValidatedCandidateDto,
} from '../../engine/strategyIntelligenceTypes.ts';
import type { Language } from '../../i18n.ts';
import { formatDateTime } from '../../utils/format.ts';
import { fetchStrategyIntelSnapshot, fetchSymbolDeepAnalysis } from './api.ts';
import { BeginnerAcademyTab } from './BeginnerAcademyTab.tsx';
import { BeginnerFriendlyOpportunitiesView } from './BeginnerFriendlyOpportunitiesView.tsx';
import { EarlyRadarAndAnalysis } from './EarlyRadarAndAnalysis.tsx';
import { OverviewTab } from './OverviewTab.tsx';
import {
  DataSourcesHealthTab,
  HistoricalPerformanceTab,
} from './PerformanceAndHealthTabs.tsx';
import { StrategyCatalogTab } from './StrategyCatalogTab.tsx';
import { StrategyCompatibilityLabTab } from './StrategyCompatibilityLabTab.tsx';
import { AlertsCenterTab, SignalTimelineTab } from './TimelineAndAlertsTabs.tsx';
import { getCenterThemeClasses, type CenterTheme } from './themeTokens.ts';

type WorkspaceTabId =
  | 'overview'
  | 'radar'
  | 'catalog'
  | 'compatibility'
  | 'analysis'
  | 'timeline'
  | 'performance'
  | 'alerts'
  | 'academy'
  | 'health';

export const StrategyIntelligenceCenterView: React.FC<{
  lang: Language;
}> = ({ lang }) => {
  const isAr = lang === 'ar';
  const [viewMode, setViewMode] = useState<'beginner' | 'advanced'>('beginner');
  const [theme, setTheme] = useState<CenterTheme>('dark');
  const tc = getCenterThemeClasses(theme);

  const [activeTab, setActiveTab] = useState<WorkspaceTabId>('overview');
  const [period, setPeriod] = useState<'all' | '24h' | '7d' | '30d'>('all');
  const [snapshot, setSnapshot] = useState<CenterSnapshotDto | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Radar filter state
  const [tierFilter, setTierFilter] = useState<CandidateTier | 'ALL'>('ALL');
  const [stageFilter, setStageFilter] = useState<CenterLifecycleStage | 'ALL'>('ALL');
  const [includeRejected, setIncludeRejected] = useState(false);

  // Deep candidate analysis state
  const [selectedCandidate, setSelectedCandidate] = useState<ValidatedCandidateDto | null>(null);
  const [deepAnalysis, setDeepAnalysis] = useState<SymbolDeepAnalysisDto | null>(null);
  const [deepLoading, setDeepLoading] = useState(false);
  const [deepError, setDeepError] = useState<string | null>(null);

  const loadSnapshot = useCallback(
    async (targetPeriod: 'all' | '24h' | '7d' | '30d' = period, background = false) => {
      if (background) setRefreshing(true);
      else setLoading(true);
      setError(null);
      const res = await fetchStrategyIntelSnapshot(targetPeriod);
      if (!res.ok || !res.data) {
        setError(res.error || 'Failed to load Strategy Intelligence Center');
        setLoading(false);
        setRefreshing(false);
        return;
      }
      setSnapshot(res.data);
      setLoading(false);
      setRefreshing(false);
    },
    [period]
  );

  useEffect(() => {
    void loadSnapshot(period, false);
  }, [period, loadSnapshot]);

  const handleSelectCandidate = useCallback(async (candidate: ValidatedCandidateDto) => {
    setSelectedCandidate(candidate);
    setActiveTab('analysis');
    setDeepAnalysis(null);
    setDeepError(null);
    setDeepLoading(true);
    const res = await fetchSymbolDeepAnalysis(candidate.symbol, String(candidate.timeframe));
    setDeepLoading(false);
    if (!res.ok || !res.data) {
      setDeepError(res.error || 'Unavailable');
      return;
    }
    setDeepAnalysis(res.data);
  }, []);

  const handleInspectBySymbol = useCallback(
    (symbol: string) => {
      if (!snapshot) return;
      const match = snapshot.candidates.find((c) => c.symbol === symbol.toUpperCase());
      if (match) {
        void handleSelectCandidate(match);
      } else {
        setActiveTab('radar');
      }
    },
    [snapshot, handleSelectCandidate]
  );

  const navItems: Array<{
    id: WorkspaceTabId;
    labelAr: string;
    labelEn: string;
    icon: React.FC<{ className?: string }>;
  }> = [
    { id: 'overview', labelAr: 'النظرة العامة', labelEn: 'Overview', icon: LayoutDashboard },
    { id: 'radar', labelAr: 'رادار الفرص المبكرة', labelEn: 'Early Radar', icon: Activity },
    { id: 'catalog', labelAr: 'دليل الاستراتيجيات', labelEn: 'Strategy Catalog', icon: BookOpenCheck },
    { id: 'compatibility', labelAr: 'مختبر توافق الاستراتيجيات', labelEn: 'Compatibility Lab', icon: Layers },
    { id: 'analysis', labelAr: 'تحليل الفرصة', labelEn: 'Opportunity Analysis', icon: Eye },
    { id: 'timeline', labelAr: 'الخط الزمني والتدقيق', labelEn: 'Signal Timeline', icon: GitCommitHorizontal },
    { id: 'performance', labelAr: 'الأداء التاريخي', labelEn: 'Historical Performance', icon: BarChart3 },
    { id: 'alerts', labelAr: 'مركز التنبيهات', labelEn: 'Alerts Center', icon: BellRing },
    { id: 'academy', labelAr: 'أكاديمية المبتدئ', labelEn: 'Beginner Academy', icon: BookOpen },
    { id: 'health', labelAr: 'المصادر وصحة النظام', labelEn: 'Data Sources & Health', icon: Database },
  ];

  return (
    <div
      dir={isAr ? 'rtl' : 'ltr'}
      className={`rounded-2xl border p-4 sm:p-6 space-y-5 transition-colors ${tc.root} ${tc.border}`}
    >
      {/* Top Institutional Header */}
      <div className={`border rounded-xl p-4 sm:p-5 flex flex-wrap items-center justify-between gap-4 ${tc.surface}`}>
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2.5">
            <h2 className={`text-lg sm:text-xl font-bold tracking-tight ${tc.textPrimary}`}>
              SCALPINGDZ — STRATEGY INTELLIGENCE CENTER
            </h2>
            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded border border-emerald-500/40 bg-emerald-500/10 text-emerald-400 text-[11px] font-bold">
              <Lock className="w-3 h-3" />
              <span>{isAr ? 'تكامل قراءة فقط' : 'READ-ONLY INTEGRATION'}</span>
            </span>
          </div>
          <p className={`text-xs ${tc.textMuted}`}>
            {isAr
              ? 'مركز تحليلي مستقل ومنضبط يفسّر مخرجات جميع الاستراتيجيات الحالية، توقيتها، جودة بياناتها، ونتائجها التاريخية دون تعديل أي محرك أو تنفيذ أوامر.'
              : 'Independent quantitative analytics hub explaining live strategy outputs, signal timing, data consistency, and historical outcomes without altering engines or executing trades.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {snapshot && (
            <span className={`text-[11px] font-mono tabular-nums ${tc.textMuted}`}>
              {isAr ? 'مزامنة:' : 'Synced:'} {formatDateTime(snapshot.generatedAt, lang)}
            </span>
          )}

          <button
            type="button"
            onClick={() => setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'))}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-medium ${tc.chipNeutral}`}
            title={theme === 'dark' ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
          >
            {theme === 'dark' ? (
              <>
                <Sun className="w-3.5 h-3.5 text-amber-400" />
                <span>{isAr ? 'فاتح' : 'Light'}</span>
              </>
            ) : (
              <>
                <Moon className="w-3.5 h-3.5 text-indigo-500" />
                <span>{isAr ? 'داكن' : 'Dark'}</span>
              </>
            )}
          </button>

          <button
            type="button"
            disabled={refreshing || loading}
            onClick={() => void loadSnapshot(period, true)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-sky-500/40 bg-sky-500/10 text-sky-400 hover:bg-sky-500/20 text-xs font-semibold disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} />
            <span>{isAr ? 'تحديث قراءة البيانات' : 'Refresh Read-Only'}</span>
          </button>
        </div>
      </div>

      {/* View Mode Toggle: Beginner Friendly vs Advanced Quantitative */}
      <div className="flex flex-wrap items-center justify-between gap-3 p-2.5 rounded-xl bg-[#090F1E] border border-[#18263E] shadow-sm">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setViewMode('beginner')}
            className={`inline-flex items-center gap-2 px-3.5 py-1.5 rounded-lg text-xs font-black transition-all ${
              viewMode === 'beginner'
                ? 'bg-[#0F9D78] text-[#04100D] shadow-[0_0_15px_rgba(15,157,120,0.3)]'
                : 'bg-[#0E172A] border border-[#1E2E4A] text-slate-300 hover:text-white'
            }`}
          >
            <Sparkles className="w-4 h-4" />
            <span>{isAr ? '🎯 صفقات الدخول المباشر (وضع المبتدئ المبسط)' : '🎯 Simple Trade Picks (Beginner)'}</span>
          </button>

          <button
            type="button"
            onClick={() => setViewMode('advanced')}
            className={`inline-flex items-center gap-2 px-3.5 py-1.5 rounded-lg text-xs font-bold transition-all ${
              viewMode === 'advanced'
                ? 'bg-[#F0B90B] text-[#060A13] shadow-[0_0_15px_rgba(240,185,11,0.3)]'
                : 'bg-[#0E172A] border border-[#1E2E4A] text-slate-400 hover:text-white'
            }`}
          >
            <Layers className="w-4 h-4" />
            <span>{isAr ? '🔬 التحليل الكمي المتقدم (9 أقسام فنية)' : '🔬 Full Quant Lab (9 Sections)'}</span>
          </button>
        </div>

        {snapshot && (
          <div className="text-[11px] font-mono text-slate-400">
            {isAr ? 'تغذية لحظية من الشموع المغلقة' : 'Live closed-candle feed'}
          </div>
        )}
      </div>

      {/* States */}
      {loading && !snapshot && (
        <div className={`border rounded-xl p-10 text-center text-xs ${tc.surface} ${tc.textMuted}`}>
          {isAr
            ? 'جاري قراءة مصادر الاستراتيجيات والسجلات التاريخية...'
            : 'Loading read-only strategy engines and historical sources...'}
        </div>
      )}

      {error && (
        <div className="border border-rose-500/40 bg-rose-500/10 rounded-xl p-4 text-xs text-rose-300 flex items-center justify-between gap-3">
          <span>{error}</span>
          <button
            type="button"
            onClick={() => void loadSnapshot(period, false)}
            className="px-3 py-1 rounded border border-rose-400/50 text-rose-200 font-semibold"
          >
            {isAr ? 'إعادة المحاولة' : 'Retry'}
          </button>
        </div>
      )}

      {/* MODE 1: BEGINNER-FRIENDLY OPPORTUNITIES VIEW (Default & Ultra Simple) */}
      {viewMode === 'beginner' && snapshot && (
        <BeginnerFriendlyOpportunitiesView
          snapshot={snapshot}
          lang={lang}
          onRefresh={() => void loadSnapshot(period, true)}
          refreshing={refreshing}
          onOpenAdvancedMode={() => setViewMode('advanced')}
        />
      )}

      {/* MODE 2: ADVANCED QUANTITATIVE 9-MODULE WORKSPACE */}
      {viewMode === 'advanced' && snapshot && (
        <>
          {/* 9-Module Workspace Navigation */}
          <nav
            aria-label="Strategy Intelligence Center Modules"
            className={`border rounded-xl p-2 flex flex-wrap items-center gap-1.5 ${tc.surface}`}
          >
            {navItems.map((item) => {
              const Icon = item.icon;
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveTab(item.id)}
                  className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold border transition-all ${
                    active
                      ? 'border-[#0F9D78]/60 bg-[#0F9D78]/20 text-[#38D6C5] shadow-[0_0_12px_rgba(15,157,120,0.2)] font-bold'
                      : `border-transparent ${tc.textSecondary} ${tc.tableRowHover}`
                  }`}
                >
                  <Icon className="w-3.5 h-3.5 shrink-0" />
                  <span>{isAr ? item.labelAr : item.labelEn}</span>
                </button>
              );
            })}
          </nav>
          {activeTab === 'overview' && (
            <OverviewTab
              lang={lang}
              theme={theme}
              overview={snapshot.overview}
              btcRegime={snapshot.btcRegime}
              onJumpToRadarTier={(t) => {
                setTierFilter(t);
                setStageFilter('ALL');
                if (t === 'REJECT') setIncludeRejected(true);
                setActiveTab('radar');
              }}
              onJumpToRadarStage={(st) => {
                setStageFilter(st);
                setTierFilter('ALL');
                if (st === 'failed_breakout' || st === 'expired_signal') {
                  setIncludeRejected(true);
                }
                setActiveTab('radar');
              }}
            />
          )}

          {activeTab === 'radar' && (
            <EarlyRadarAndAnalysis
              lang={lang}
              theme={theme}
              candidates={snapshot.candidates}
              btcRegime={snapshot.btcRegime}
              tierFilter={tierFilter}
              stageFilter={stageFilter}
              includeRejected={includeRejected}
              onChangeTierFilter={setTierFilter}
              onChangeStageFilter={setStageFilter}
              onChangeIncludeRejected={setIncludeRejected}
              selectedCandidate={null}
              deepAnalysis={null}
              deepLoading={false}
              deepError={null}
              onSelectCandidate={(c) => void handleSelectCandidate(c)}
              onCloseAnalysis={() => setSelectedCandidate(null)}
            />
          )}

          {activeTab === 'analysis' && (
            <>
              {selectedCandidate ? (
                <EarlyRadarAndAnalysis
                  lang={lang}
                  theme={theme}
                  candidates={snapshot.candidates}
                  btcRegime={snapshot.btcRegime}
                  tierFilter={tierFilter}
                  stageFilter={stageFilter}
                  includeRejected={includeRejected}
                  onChangeTierFilter={setTierFilter}
                  onChangeStageFilter={setStageFilter}
                  onChangeIncludeRejected={setIncludeRejected}
                  selectedCandidate={selectedCandidate}
                  deepAnalysis={deepAnalysis}
                  deepLoading={deepLoading}
                  deepError={deepError}
                  onSelectCandidate={(c) => void handleSelectCandidate(c)}
                  onCloseAnalysis={() => {
                    setSelectedCandidate(null);
                    setActiveTab('radar');
                  }}
                />
              ) : (
                <div className={`border rounded-xl p-6 space-y-4 ${tc.surface}`}>
                  <div className={`text-sm font-bold ${tc.textPrimary}`}>
                    {isAr
                      ? 'اختر عملة لفتح التحليل التفصيلي المبتدئ'
                      : 'Select a Candidate to Open Opportunity Analysis'}
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {snapshot.candidates.slice(0, 12).map((c) => (
                      <button
                        key={c.symbol}
                        type="button"
                        onClick={() => void handleSelectCandidate(c)}
                        className={`px-3 py-1.5 rounded-lg border text-xs font-mono font-bold ${tc.chipNeutral}`}
                      >
                        {c.symbol} ({c.originalScore ?? 'N/A'})
                      </button>
                    ))}
                    {snapshot.candidates.length === 0 && (
                      <span className={`text-xs ${tc.textMuted}`}>
                        {isAr
                          ? 'لا توجد مرشحات متاحة حالياً في نتائج الفحص.'
                          : 'No scan candidates available right now.'}
                      </span>
                    )}
                  </div>
                </div>
              )}
            </>
          )}

          {activeTab === 'catalog' && (
            <StrategyCatalogTab
              lang={lang}
              theme={theme}
              catalog={snapshot.strategyCatalog}
            />
          )}

          {activeTab === 'compatibility' && (
            <StrategyCompatibilityLabTab lang={lang} theme={theme} />
          )}

          {activeTab === 'timeline' && (
            <SignalTimelineTab
              lang={lang}
              theme={theme}
              transitions={snapshot.timelineTransitions}
              deliveries={snapshot.deliveryAudit}
              candidates={snapshot.candidates}
              onInspectSymbol={handleInspectBySymbol}
            />
          )}

          {activeTab === 'performance' && (
            <HistoricalPerformanceTab
              lang={lang}
              theme={theme}
              report={snapshot.historicalPerformance}
              period={period}
              onChangePeriod={(p) => setPeriod(p)}
            />
          )}

          {activeTab === 'alerts' && (
            <AlertsCenterTab
              lang={lang}
              theme={theme}
              alerts={snapshot.alerts}
              onInspectSymbol={handleInspectBySymbol}
            />
          )}

          {activeTab === 'academy' && <BeginnerAcademyTab lang={lang} theme={theme} />}

          {activeTab === 'health' && (
            <DataSourcesHealthTab
              lang={lang}
              theme={theme}
              sources={snapshot.dataSources}
              unavailableSummary={snapshot.unavailableSourcesSummary}
            />
          )}
        </>
      )}
    </div>
  );
};
