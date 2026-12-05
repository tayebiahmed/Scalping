import React from 'react';
import {
  Activity,
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Clock,
  Layers,
  ShieldAlert,
} from 'lucide-react';
import type {
  BtcRegimeSnapshot,
  CenterLifecycleStage,
  CandidateTier,
  OverviewFunnelMetrics,
} from '../../engine/strategyIntelligenceTypes.ts';
import type { Language } from '../../i18n.ts';
import { formatDateTime, formatPrice } from '../../utils/format.ts';
import {
  getCenterThemeClasses,
  LIFECYCLE_META,
  TIER_META,
  type CenterTheme,
} from './themeTokens.ts';

interface OverviewTabProps {
  lang: Language;
  theme: CenterTheme;
  overview: OverviewFunnelMetrics;
  btcRegime: BtcRegimeSnapshot | null;
  onJumpToRadarTier: (tier: CandidateTier) => void;
  onJumpToRadarStage: (stage: CenterLifecycleStage) => void;
}

export const OverviewTab: React.FC<OverviewTabProps> = ({
  lang,
  theme,
  overview,
  btcRegime,
  onJumpToRadarTier,
  onJumpToRadarStage,
}) => {
  const isAr = lang === 'ar';
  const tc = getCenterThemeClasses(theme);

  const funnelSteps = [
    {
      labelAr: 'الكون المراقب',
      labelEn: 'Monitored Universe',
      value: overview.monitoredUniverseCount,
      hintAr: `الحد المضبوط: ${overview.activeScanPairLimit || 'الكل'}`,
      hintEn: `Pair Limit: ${overview.activeScanPairLimit || 'All'}`,
    },
    {
      labelAr: 'العملات المكتشفة',
      labelEn: 'Discovered Pairs',
      value: overview.discoveredCandidatesCount,
      hintAr: 'مقاسة في آخر فحص',
      hintEn: 'Evaluated in latest scan',
    },
    {
      labelAr: 'المرشحات المؤهلة',
      labelEn: 'Qualified (>=65)',
      value: overview.qualifiedCandidatesCount,
      hintAr: 'بدون REJECT',
      hintEn: 'Non-REJECT >= 65',
    },
    {
      labelAr: 'المعروض في الرادار',
      labelEn: 'Displayed (Active)',
      value: overview.displayedNonRejectCount,
      hintAr: `مستبعد REJECT: ${overview.tierCounts.REJECT}`,
      hintEn: `REJECT hidden by default: ${overview.tierCounts.REJECT}`,
    },
  ];

  const pipelineCards = [
    {
      labelAr: 'مراحل مبكرة (Early Stage)',
      labelEn: 'Early-Stage Candidates',
      value: overview.earlyStageCount,
      icon: Activity,
      tone: 'text-sky-400',
    },
    {
      labelAr: 'بانتظار التأكيد',
      labelEn: 'Awaiting Confirmation',
      value: overview.awaitingConfirmationCount,
      icon: Clock,
      tone: 'text-amber-400',
    },
    {
      labelAr: 'مؤكدة أصلياً فقط',
      labelEn: 'Confirmed (Source Engine)',
      value: overview.confirmedCount,
      icon: CheckCircle2,
      tone: 'text-emerald-400',
    },
    {
      labelAr: 'فاشلة أو منتهية',
      labelEn: 'Failed / Expired',
      value: overview.failedOrExpiredCount,
      icon: AlertTriangle,
      tone: 'text-rose-400',
    },
    {
      labelAr: 'مخاطر أو تضارب عالٍ',
      labelEn: 'High-Risk / Conflicting',
      value: overview.highRiskOrConflictingCount,
      icon: ShieldAlert,
      tone: 'text-orange-400',
    },
    {
      labelAr: 'الاستراتيجيات النشطة',
      labelEn: 'Active Strategies',
      value: `${overview.activeStrategiesCount}/${overview.totalCatalogStrategiesCount}`,
      icon: Layers,
      tone: 'text-indigo-400',
    },
  ];

  const orderedStages: CenterLifecycleStage[] = [
    'early_watch',
    'accumulation_compression',
    'momentum_building',
    'near_breakout',
    'confirmed_breakout',
    'failed_breakout',
    'expired_signal',
    'high_volatility_risk',
  ];

  return (
    <div className="space-y-6">
      {/* BTC Context Strip */}
      <div className={`border rounded-xl p-4 flex flex-wrap items-center justify-between gap-4 ${tc.surface}`}>
        <div className="space-y-1">
          <div className={`text-[11px] font-semibold uppercase tracking-wider ${tc.textMuted}`}>
            {isAr ? 'سياق البيتكوين العام (BTC Regime Guard)' : 'Macro Context · BTC Regime Guard'}
          </div>
          {btcRegime ? (
            <div className="flex flex-wrap items-center gap-3 text-xs">
              <span className={`font-bold text-sm ${tc.textPrimary}`}>
                {isAr ? btcRegime.labelAr : btcRegime.labelEn}
              </span>
              <span className={tc.textMuted}>·</span>
              <span className="font-mono tabular-nums">
                BTC ${formatPrice(btcRegime.btcPrice)}
              </span>
              <span className={tc.textMuted}>·</span>
              <span className="font-mono tabular-nums">
                1h: {btcRegime.change1hPct >= 0 ? '+' : ''}
                {btcRegime.change1hPct.toFixed(2)}%
              </span>
              <span className={tc.textMuted}>·</span>
              <span className="font-mono tabular-nums">
                4h: {btcRegime.change4hPct >= 0 ? '+' : ''}
                {btcRegime.change4hPct.toFixed(2)}%
              </span>
              <span className={tc.textMuted}>·</span>
              <span className={tc.textSecondary}>
                {isAr ? btcRegime.reasonAr : btcRegime.reasonEn}
              </span>
            </div>
          ) : (
            <div className={`text-xs ${tc.textMuted}`}>
              {isAr
                ? 'حالة BTC غير متوفرة في الذاكرة الحالية (بانتظار أول دورة فحص).'
                : 'BTC Regime snapshot unavailable until first scanner cycle completes.'}
            </div>
          )}
        </div>

        <div className={`text-xs font-mono tabular-nums space-y-0.5 text-end ${tc.textMuted}`}>
          <div>
            {isAr ? 'وضع التغذية:' : 'Feed Mode:'}{' '}
            <span className={tc.textPrimary}>{overview.wsMode}</span>
          </div>
          <div>
            {isAr ? 'آخر مسح:' : 'Last Scan:'}{' '}
            <span className={tc.textPrimary}>{formatDateTime(overview.lastScanCompletedAt, lang)}</span>
          </div>
        </div>
      </div>

      {/* Monitored -> Discovered -> Qualified -> Displayed Funnel */}
      <div className={`border rounded-xl p-5 space-y-4 ${tc.surface}`}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className={`text-sm font-bold ${tc.textPrimary}`}>
            {isAr
              ? 'مسار التصفية الكمي (من الكون الكامل إلى المرشحات المعروضة)'
              : 'Quantitative Funnel · Monitored Universe to Displayed Candidates'}
          </h3>
          <span className={`text-xs font-mono tabular-nums ${tc.textMuted}`}>
            {isAr ? 'حالة الحداثة:' : 'Freshness:'}{' '}
            <strong className={tc.textPrimary}>{overview.dataFreshnessStatus.toUpperCase()}</strong>
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          {funnelSteps.map((step, idx) => (
            <div
              key={step.labelEn}
              className={`border rounded-lg p-4 flex items-center justify-between gap-2 ${tc.surfaceElevated}`}
            >
              <div className="space-y-1">
                <div className={`text-xs ${tc.textMuted}`}>
                  {isAr ? step.labelAr : step.labelEn}
                </div>
                <div className={`text-2xl font-bold font-mono tabular-nums ${tc.textPrimary}`}>
                  {step.value}
                </div>
                <div className={`text-[11px] ${tc.textMuted}`}>
                  {isAr ? step.hintAr : step.hintEn}
                </div>
              </div>
              {idx < funnelSteps.length - 1 && (
                <ArrowRight
                  className={`hidden lg:block w-4 h-4 shrink-0 ${tc.textMuted} ${isAr ? 'rotate-180' : ''}`}
                />
              )}
            </div>
          ))}
        </div>
      </div>

      {/* Pipeline Status Counters */}
      <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-3">
        {pipelineCards.map((card) => {
          const Icon = card.icon;
          return (
            <div key={card.labelEn} className={`border rounded-xl p-4 space-y-2 ${tc.surface}`}>
              <div className="flex items-center justify-between">
                <span className={`text-xs ${tc.textMuted}`}>
                  {isAr ? card.labelAr : card.labelEn}
                </span>
                <Icon className={`w-4 h-4 ${card.tone}`} />
              </div>
              <div className={`text-2xl font-bold font-mono tabular-nums ${tc.textPrimary}`}>
                {card.value}
              </div>
            </div>
          );
        })}
      </div>

      {/* Tier Distribution (A / B / C / REJECT) + 8 Lifecycle Stage Breakdown */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className={`lg:col-span-5 border rounded-xl p-5 space-y-4 ${tc.surface}`}>
          <div>
            <h3 className={`text-sm font-bold ${tc.textPrimary}`}>
              {isAr ? 'تصنيف الفرص المنضبط (A / B / C / REJECT)' : 'Deterministic Quality Tiers (A / B / C / REJECT)'}
            </h3>
            <p className={`text-xs mt-1 ${tc.textMuted}`}>
              {isAr
                ? 'اضغط على أي فئة لفتحها مباشرة في رادار الفرص المبكرة.'
                : 'Select any tier to jump straight into the filtered radar.'}
            </p>
          </div>
          <div className="grid grid-cols-2 gap-3">
            {(['A', 'B', 'C', 'REJECT'] as CandidateTier[]).map((tier) => {
              const meta = TIER_META[tier];
              const count = overview.tierCounts[tier];
              const tone = theme === 'dark' ? meta.toneDark : meta.toneLight;
              return (
                <button
                  key={tier}
                  type="button"
                  onClick={() => onJumpToRadarTier(tier)}
                  className={`border rounded-lg p-3.5 text-start transition-opacity hover:opacity-90 ${tone}`}
                >
                  <div className="text-xs font-bold">
                    {isAr ? meta.labelAr : meta.labelEn}
                  </div>
                  <div className="text-2xl font-bold font-mono tabular-nums mt-1">
                    {count}
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        <div className={`lg:col-span-7 border rounded-xl p-5 space-y-4 ${tc.surface}`}>
          <div>
            <h3 className={`text-sm font-bold ${tc.textPrimary}`}>
              {isAr ? 'توزيع مراحل دورة الحياة (8 مراحل)' : '8-Stage Signal Lifecycle Breakdown'}
            </h3>
            <p className={`text-xs mt-1 ${tc.textMuted}`}>
              {isAr
                ? 'الاختراق المؤكد يُحتسب فقط عندما يؤكده المحرك الأصلي على شمعة مغلقة.'
                : 'Confirmed Breakout counts strictly original closed-candle engine confirmations.'}
            </p>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
            {orderedStages.map((stage) => {
              const meta = LIFECYCLE_META[stage];
              const count = overview.lifecycleCounts[stage];
              const tone = theme === 'dark' ? meta.toneDark : meta.toneLight;
              return (
                <button
                  key={stage}
                  type="button"
                  onClick={() => onJumpToRadarStage(stage)}
                  className={`border rounded-lg p-3 text-start transition-opacity hover:opacity-90 ${tone}`}
                >
                  <div className="text-[11px] font-semibold truncate">
                    {isAr ? meta.labelAr : meta.labelEn}
                  </div>
                  <div className="text-xl font-bold font-mono tabular-nums mt-1">
                    {count}
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Explicit Counter Definitions Table */}
      <div className={`border rounded-xl p-5 space-y-3 ${tc.surface}`}>
        <h3 className={`text-sm font-bold ${tc.textPrimary}`}>
          {isAr ? 'تعريفات العدادات والشفافية' : 'Metric & Counter Definitions'}
        </h3>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {overview.definitions.map((def) => (
            <div key={def.key} className={`border rounded-lg p-3 space-y-1 ${tc.surfaceElevated}`}>
              <div className={`text-xs font-bold ${tc.textPrimary}`}>
                {isAr ? def.labelAr : def.labelEn}
              </div>
              <p className={`text-xs ${tc.textMuted}`}>
                {isAr ? def.meaningAr : def.meaningEn}
              </p>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
