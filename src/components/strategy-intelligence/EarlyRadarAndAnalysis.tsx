import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Eye,
  Filter,
  HelpCircle,
  Search,
  ShieldAlert,
  XCircle,
} from 'lucide-react';
import type {
  BtcRegimeSnapshot,
  CandidateTier,
  CenterLifecycleStage,
  SymbolDeepAnalysisDto,
  ValidatedCandidateDto,
} from '../../engine/strategyIntelligenceTypes.ts';
import type { Language } from '../../i18n.ts';
import {
  formatCompactUsd,
  formatDateTime,
  formatPct,
  formatPrice,
} from '../../utils/format.ts';
import {
  BEGINNER_GLOSSARY,
  getCenterThemeClasses,
  LIFECYCLE_META,
  TIER_META,
  type CenterTheme,
} from './themeTokens.ts';

interface EarlyRadarProps {
  lang: Language;
  theme: CenterTheme;
  candidates: ValidatedCandidateDto[];
  btcRegime: BtcRegimeSnapshot | null;
  tierFilter: CandidateTier | 'ALL';
  stageFilter: CenterLifecycleStage | 'ALL';
  includeRejected: boolean;
  onChangeTierFilter: (t: CandidateTier | 'ALL') => void;
  onChangeStageFilter: (s: CenterLifecycleStage | 'ALL') => void;
  onChangeIncludeRejected: (v: boolean) => void;
  selectedCandidate: ValidatedCandidateDto | null;
  deepAnalysis: SymbolDeepAnalysisDto | null;
  deepLoading: boolean;
  deepError: string | null;
  onSelectCandidate: (candidate: ValidatedCandidateDto) => void;
  onCloseAnalysis: () => void;
}

const ORDERED_STAGES: CenterLifecycleStage[] = [
  'early_watch',
  'accumulation_compression',
  'momentum_building',
  'near_breakout',
  'confirmed_breakout',
  'failed_breakout',
  'expired_signal',
  'high_volatility_risk',
];

const CandleLineChart: React.FC<{
  closes: number[];
  entryPrice: number | null;
  stopLoss: number | null;
  tp1: number | null;
  theme: CenterTheme;
}> = ({ closes, entryPrice, stopLoss, tp1, theme }) => {
  if (closes.length < 2) return null;
  const allVals = [
    ...closes,
    ...(entryPrice ? [entryPrice] : []),
    ...(stopLoss ? [stopLoss] : []),
    ...(tp1 ? [tp1] : []),
  ];
  const minVal = Math.min(...allVals);
  const maxVal = Math.max(...allVals);
  const span = Math.max(maxVal - minVal, minVal * 0.001 || 1e-8);
  const w = 640;
  const h = 140;
  const pad = 12;

  const toY = (v: number) => h - pad - ((v - minVal) / span) * (h - pad * 2);
  const points = closes
    .map((c, idx) => {
      const x = pad + (idx / Math.max(1, closes.length - 1)) * (w - pad * 2);
      return `${x.toFixed(1)},${toY(c).toFixed(1)}`;
    })
    .join(' ');

  return (
    <svg
      viewBox={`0 0 ${w} ${h}`}
      className="w-full h-36 rounded-lg border"
      style={{
        borderColor: theme === 'dark' ? '#1E293B' : '#E2E8F0',
        backgroundColor: theme === 'dark' ? '#070B14' : '#F8FAFC',
      }}
      aria-label="Closed Candle Price Action"
    >
      {tp1 && (
        <line
          x1={pad}
          y1={toY(tp1)}
          x2={w - pad}
          y2={toY(tp1)}
          stroke="#10B981"
          strokeDasharray="4 4"
          strokeWidth="1"
        />
      )}
      {entryPrice && (
        <line
          x1={pad}
          y1={toY(entryPrice)}
          x2={w - pad}
          y2={toY(entryPrice)}
          stroke="#38BDF8"
          strokeDasharray="3 3"
          strokeWidth="1"
        />
      )}
      {stopLoss && (
        <line
          x1={pad}
          y1={toY(stopLoss)}
          x2={w - pad}
          y2={toY(stopLoss)}
          stroke="#F43F5E"
          strokeDasharray="4 4"
          strokeWidth="1"
        />
      )}
      <polyline fill="none" stroke="#38BDF8" strokeWidth="2" points={points} />
    </svg>
  );
};

export const EarlyRadarAndAnalysis: React.FC<EarlyRadarProps> = ({
  lang,
  theme,
  candidates,
  btcRegime,
  tierFilter,
  stageFilter,
  includeRejected,
  onChangeTierFilter,
  onChangeStageFilter,
  onChangeIncludeRejected,
  selectedCandidate,
  deepAnalysis,
  deepLoading,
  deepError,
  onSelectCandidate,
  onCloseAnalysis,
}) => {
  const isAr = lang === 'ar';
  const tc = getCenterThemeClasses(theme);

  const [search, setSearch] = useState('');
  const [strategyFilter, setStrategyFilter] = useState('ALL');
  const [timeframeFilter, setTimeframeFilter] = useState('ALL');
  const [freshnessFilter, setFreshnessFilter] = useState('ALL');
  const [minScore, setMinScore] = useState(0);
  const [page, setPage] = useState(1);
  const [glossaryOpen, setGlossaryOpen] = useState(false);
  const pageSize = 20;

  const uniqueStrategies = useMemo(
    () => Array.from(new Set(candidates.map((c) => c.primaryEngineId))).sort(),
    [candidates]
  );
  const uniqueTimeframes = useMemo(
    () => Array.from(new Set(candidates.map((c) => String(c.timeframe)))).sort(),
    [candidates]
  );

  const filtered = useMemo(() => {
    const q = search.trim().toUpperCase();
    return candidates.filter((c) => {
      if (!includeRejected && tierFilter !== 'REJECT' && c.tier === 'REJECT') return false;
      if (tierFilter !== 'ALL' && c.tier !== tierFilter) return false;
      if (stageFilter !== 'ALL' && c.lifecycleStage !== stageFilter) return false;
      if (strategyFilter !== 'ALL' && c.primaryEngineId !== strategyFilter) return false;
      if (timeframeFilter !== 'ALL' && String(c.timeframe) !== timeframeFilter) return false;
      if (freshnessFilter !== 'ALL' && c.freshnessStatus !== freshnessFilter) return false;
      if ((c.originalScore ?? 0) < minScore) return false;
      if (q && !c.symbol.includes(q) && !c.baseAsset.includes(q)) return false;
      return true;
    });
  }, [
    candidates,
    includeRejected,
    tierFilter,
    stageFilter,
    strategyFilter,
    timeframeFilter,
    freshnessFilter,
    minScore,
    search,
  ]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const pageRows = filtered.slice((safePage - 1) * pageSize, safePage * pageSize);

  // If a candidate is selected, render Module 4: Opportunity Analysis (Detail View)
  if (selectedCandidate) {
    const c = deepAnalysis?.candidate ?? selectedCandidate;
    const stageMeta = LIFECYCLE_META[c.lifecycleStage];
    const tierMeta = TIER_META[c.tier];
    const audit = c.levelsAudit;

    return (
      <div className="space-y-5">
        <div className={`border rounded-xl p-4 flex flex-wrap items-center justify-between gap-3 ${tc.surface}`}>
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={onCloseAnalysis}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-semibold ${tc.chipNeutral}`}
            >
              <ArrowLeft className={`w-3.5 h-3.5 ${isAr ? 'rotate-180' : ''}`} />
              <span>{isAr ? 'العودة إلى الرادار' : 'Back to Radar'}</span>
            </button>

            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h3 className={`text-lg font-bold font-mono ${tc.textPrimary}`}>{c.symbol}</h3>
                <span
                  className={`px-2 py-0.5 rounded border text-[11px] font-bold ${
                    theme === 'dark' ? tierMeta.toneDark : tierMeta.toneLight
                  }`}
                >
                  {isAr ? tierMeta.labelAr : tierMeta.labelEn}
                </span>
                <span
                  className={`px-2 py-0.5 rounded border text-[11px] font-semibold ${
                    theme === 'dark' ? stageMeta.toneDark : stageMeta.toneLight
                  }`}
                >
                  {isAr ? stageMeta.labelAr : stageMeta.labelEn}
                </span>
              </div>
              <div className={`text-xs mt-0.5 ${tc.textMuted}`}>
                {isAr ? c.primaryEngineNameAr : c.primaryEngineNameEn} · TF{' '}
                <span className="font-mono">{c.timeframe}</span> ·{' '}
                {isAr ? c.spotEligibilityReasonAr : c.spotEligibilityReasonEn}
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={() => setGlossaryOpen((v) => !v)}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs ${tc.chipNeutral}`}
          >
            <HelpCircle className="w-3.5 h-3.5 text-sky-400" />
            <span>{isAr ? 'مصطلحات للمبتدئ' : 'Beginner Glossary'}</span>
          </button>
        </div>

        {glossaryOpen && (
          <div className={`border rounded-xl p-4 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3 ${tc.surface}`}>
            {BEGINNER_GLOSSARY.map((g) => (
              <div key={g.term} className={`border rounded-lg p-3 space-y-1 ${tc.surfaceElevated}`}>
                <div className={`text-xs font-bold font-mono text-sky-400`}>{g.term}</div>
                <div className={`text-xs ${tc.textSecondary}`}>{isAr ? g.ar : g.en}</div>
              </div>
            ))}
          </div>
        )}

        {deepLoading && (
          <div className={`border rounded-xl p-4 text-xs ${tc.surface} ${tc.textMuted}`}>
            {isAr
              ? 'جاري قراءة الشموع المغلقة وعمق دفتر الأوامر (قراءة فقط)...'
              : 'Loading read-only closed candles & L2 order book depth...'}
          </div>
        )}
        {deepError && (
          <div className={`border rounded-xl p-3 text-xs border-amber-500/40 bg-amber-500/10 text-amber-300`}>
            {isAr
              ? `تعذر جلب التفاصيل الحية الإضافية (${deepError}) — يتم عرض بيانات الفحص المخزنة كما هي.`
              : `Additional live depth unavailable (${deepError}) — showing cached scan data untouched.`}
          </div>
        )}

        {/* Section A: What Happened? */}
        <div className={`border rounded-xl p-5 space-y-4 ${tc.surface}`}>
          <h4 className={`text-sm font-bold ${tc.textPrimary}`}>
            {isAr ? 'أ. ماذا حدث؟ (تفسير الإشارة وتصويت المحركات)' : 'A. What Happened? (Signal Summary & Multi-Engine Agreement)'}
          </h4>

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
            <div className={`border rounded-lg p-4 space-y-2 ${tc.surfaceElevated}`}>
              <div className={`text-xs font-bold ${tc.textPrimary}`}>
                {isAr ? 'سبب التصنيف الأصلي' : 'Original Engine Verdict'}
              </div>
              <div className="flex items-baseline gap-3">
                <span className={`text-2xl font-bold font-mono tabular-nums ${tc.textPrimary}`}>
                  {c.originalScore !== null ? `${c.originalScore}/100` : 'N/A'}
                </span>
                <span className={`text-xs ${tc.textMuted}`}>
                  {isAr ? 'الموثوقية:' : 'Reliability:'}{' '}
                  <span className="font-mono tabular-nums">
                    {c.originalReliabilityScore !== null ? `${c.originalReliabilityScore}/100` : 'N/A'}
                  </span>
                </span>
              </div>
              <p className={`text-xs ${tc.textSecondary}`}>{isAr ? c.tierReasonAr : c.tierReasonEn}</p>
              <p className={`text-[11px] ${tc.textMuted}`}>
                {isAr ? c.tierIsNonGuaranteeNoteAr : c.tierIsNonGuaranteeNoteEn}
              </p>
            </div>

            <div className={`lg:col-span-2 border rounded-lg p-4 space-y-3 ${tc.surfaceElevated}`}>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className={`text-xs font-bold ${tc.textPrimary}`}>
                  {isAr ? 'توافق وتضارب المحركات' : 'Multi-Engine Agreement / Disagreement'}
                </span>
                <span className={`text-xs font-mono tabular-nums ${tc.textMuted}`}>
                  {isAr
                    ? `مؤيد: ${c.agreeCount} · محذر/ضعيف: ${c.disagreeCount} · غير متوفر: ${c.unavailableEnginesCount}`
                    : `Bullish: ${c.agreeCount} · Caution: ${c.disagreeCount} · N/A: ${c.unavailableEnginesCount}`}
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                {c.engineVotes.map((v) => (
                  <div
                    key={v.engineId}
                    className={`border rounded p-2.5 text-xs flex items-center justify-between gap-2 ${tc.border}`}
                  >
                    <div className="min-w-0">
                      <div className={`font-semibold truncate ${tc.textPrimary}`}>
                        {isAr ? v.labelAr : v.labelEn}
                      </div>
                      <div className={`text-[10px] font-mono truncate ${tc.textMuted}`}>
                        {v.timeframe || 'N/A'} · {v.classification || '—'}
                      </div>
                    </div>
                    <span
                      className={`font-mono tabular-nums font-bold shrink-0 ${
                        !v.available
                          ? tc.textMuted
                          : v.stance === 'bullish'
                            ? 'text-emerald-400'
                            : v.stance === 'caution_or_bearish'
                              ? 'text-rose-400'
                              : 'text-amber-400'
                      }`}
                    >
                      {v.score !== null ? v.score : 'N/A'}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className={`border rounded-lg p-4 space-y-2 ${tc.surfaceElevated}`}>
              <div className="text-xs font-bold text-emerald-400">
                {isAr ? `الشروط المتحققة (${c.metConditions.length})` : `Met Conditions (${c.metConditions.length})`}
              </div>
              {c.metConditions.length > 0 ? (
                <ul className="space-y-1 text-xs">
                  {c.metConditions.map((m) => (
                    <li key={m.key} className={`flex items-center justify-between gap-2 ${tc.textSecondary}`}>
                      <span>{isAr ? m.labelAr : m.labelEn}</span>
                      <span className="font-mono tabular-nums text-emerald-400">
                        +{m.points}/{m.maxPoints}
                      </span>
                    </li>
                  ))}
                </ul>
              ) : (
                <div className={`text-xs ${tc.textMuted}`}>
                  {(isAr ? c.reasonsAr : c.reasonsEn).join(' · ') ||
                    (isAr ? 'لا توجد تفاصيل شروط إضافية.' : 'No additional met conditions recorded.')}
                </div>
              )}
            </div>

            <div className={`border rounded-lg p-4 space-y-2 ${tc.surfaceElevated}`}>
              <div className="text-xs font-bold text-amber-400">
                {isAr ? `شروط غير مكتملة / تحذيرات (${c.unmetConditions.length})` : `Unmet Conditions / Risks (${c.unmetConditions.length})`}
              </div>
              {c.unmetConditions.length > 0 ? (
                <ul className="space-y-1 text-xs">
                  {c.unmetConditions.map((u) => (
                    <li key={u.key} className={`flex items-center justify-between gap-2 ${tc.textSecondary}`}>
                      <span>{isAr ? u.labelAr : u.labelEn}</span>
                      <span className="font-mono tabular-nums text-amber-400">
                        0/{u.maxPoints}
                      </span>
                    </li>
                  ))}
                </ul>
              ) : (
                <div className={`text-xs ${tc.textMuted}`}>
                  {(isAr ? c.warningsAr : c.warningsEn).join(' · ') ||
                    (isAr ? 'لا توجد عوامل سلبية صريحة.' : 'No explicit negative factors recorded.')}
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Section B: Market Information & Read-Only L2 / Candles */}
        <div className={`border rounded-xl p-5 space-y-4 ${tc.surface}`}>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h4 className={`text-sm font-bold ${tc.textPrimary}`}>
              {isAr ? 'ب. معلومات السوق والسيولة وتدفق الأوامر' : 'B. Market Information, Technicals & Order Flow'}
            </h4>
            {btcRegime && (
              <span className={`text-xs ${tc.textMuted}`}>
                BTC: <strong className={tc.textPrimary}>{isAr ? btcRegime.labelAr : btcRegime.labelEn}</strong>
              </span>
            )}
          </div>

          {deepAnalysis && deepAnalysis.recentCandles.length >= 2 ? (
            <div className="space-y-1.5">
              <div className={`text-[11px] flex items-center justify-between ${tc.textMuted}`}>
                <span>
                  {isAr
                    ? `حركة الشموع المغلقة (${deepAnalysis.candlesTimeframe}) — المصدر: ${deepAnalysis.candlesSource}`
                    : `Closed Candles (${deepAnalysis.candlesTimeframe}) · Source: ${deepAnalysis.candlesSource}`}
                </span>
                <span className="font-mono">TP1 (Green) · Entry (Blue) · Invalidation (Red)</span>
              </div>
              <CandleLineChart
                closes={deepAnalysis.recentCandles.map((k) => k.c)}
                entryPrice={c.sourceLevels.entryPrice}
                stopLoss={c.sourceLevels.stopLoss}
                tp1={c.sourceLevels.tp1}
                theme={theme}
              />
            </div>
          ) : (
            <div className={`border rounded-lg p-3 text-xs ${tc.surfaceElevated} ${tc.textMuted}`}>
              {isAr
                ? 'سلسلة الشموع التفصيلية غير متوفرة حالياً للرسم؛ البيانات الرقمية أدناه من مخرجات الفحص المخزنة.'
                : 'Closed candle series unavailable for chart rendering; numeric indicators below reflect scan output.'}
            </div>
          )}

          <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-6 gap-3 text-xs">
            {[
              { k: isAr ? 'السعر الحالي' : 'Spot Price', v: c.price ? `$${formatPrice(c.price)}` : 'N/A' },
              {
                k: isAr ? 'تغير 24س' : '24h Change',
                v: c.priceChange24hPct !== null ? formatPct(c.priceChange24hPct) : 'N/A',
              },
              {
                k: isAr ? 'حجم 24س' : '24h Volume',
                v: c.quoteVolume24hUsd !== null ? formatCompactUsd(c.quoteVolume24hUsd) : 'N/A',
              },
              {
                k: 'Spread %',
                v: c.indicators.spreadPct !== null ? `${c.indicators.spreadPct.toFixed(3)}%` : 'N/A',
              },
              { k: 'RSI', v: c.indicators.rsi !== null ? c.indicators.rsi.toFixed(1) : 'N/A' },
              {
                k: 'MACD Hist',
                v: c.indicators.macdHistogram !== null ? c.indicators.macdHistogram.toFixed(5) : 'N/A',
              },
              {
                k: 'BB Width %ile',
                v: c.indicators.bbWidthPercentile !== null ? `${c.indicators.bbWidthPercentile}%` : 'N/A',
              },
              {
                k: 'ATR %',
                v: c.indicators.atrPct !== null ? `${c.indicators.atrPct.toFixed(2)}%` : 'N/A',
              },
              {
                k: 'CVD-20 USD',
                v:
                  deepAnalysis?.cvdSnapshot
                    ? formatCompactUsd(deepAnalysis.cvdSnapshot.cvd20Usd)
                    : c.indicators.cvd20Usd !== null
                      ? formatCompactUsd(c.indicators.cvd20Usd)
                      : 'N/A',
              },
              {
                k: 'Taker Buy %',
                v:
                  c.indicators.takerBuyPct !== null
                    ? `${c.indicators.takerBuyPct.toFixed(1)}%`
                    : 'N/A',
              },
              {
                k: 'OB Buy %',
                v:
                  c.indicators.orderbookBuyPct !== null
                    ? `${c.indicators.orderbookBuyPct.toFixed(1)}%`
                    : 'N/A',
              },
              {
                k: isAr ? 'ثقة الانفجار' : 'Lifecycle Conf.',
                v: c.preExplosionConfidencePct !== null ? `${c.preExplosionConfidencePct}%` : 'N/A',
              },
            ].map((cell) => (
              <div key={cell.k} className={`border rounded-lg p-3 ${tc.surfaceElevated}`}>
                <div className={`text-[11px] ${tc.textMuted}`}>{cell.k}</div>
                <div className={`font-mono tabular-nums font-bold mt-1 ${tc.textPrimary}`}>{cell.v}</div>
              </div>
            ))}
          </div>

          {/* Read-only L2 Walls & Pre-Pump Horizons */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className={`border rounded-lg p-4 space-y-2 ${tc.surfaceElevated}`}>
              <div className={`text-xs font-bold ${tc.textPrimary}`}>
                {isAr ? 'جدران السيولة L2 (قراءة فقط)' : 'L2 Order Book Walls (Read-Only)'}
              </div>
              {deepAnalysis?.orderBookWalls ? (
                <div className="text-xs space-y-2">
                  <div className={tc.textSecondary}>
                    {isAr ? deepAnalysis.orderBookWalls.wallBiasLabelAr : deepAnalysis.orderBookWalls.wallBiasLabelEn} ·
                    Imbalance ±2%: <span className="font-mono">{deepAnalysis.orderBookWalls.imbalancePct}%</span>
                  </div>
                  <div className="grid grid-cols-2 gap-2 text-[11px] font-mono tabular-nums">
                    <div>
                      <div className="text-emerald-400 font-semibold mb-1">Top Bid Walls</div>
                      {deepAnalysis.orderBookWalls.topBidWalls.slice(0, 3).map((w, i) => (
                        <div key={i}>
                          ${formatPrice(w.price)} ({formatCompactUsd(w.usdValue)})
                        </div>
                      ))}
                    </div>
                    <div>
                      <div className="text-rose-400 font-semibold mb-1">Top Ask Walls</div>
                      {deepAnalysis.orderBookWalls.topAskWalls.slice(0, 3).map((w, i) => (
                        <div key={i}>
                          ${formatPrice(w.price)} ({formatCompactUsd(w.usdValue)})
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              ) : (
                <div className={`text-xs ${tc.textMuted}`}>
                  {isAr
                    ? 'بيانات جدران L2 العميقة غير متوفرة حالياً (لم يتم افتراض أي قيم).'
                    : 'Deep L2 order book walls unavailable right now (no synthetic data substituted).'}
                </div>
              )}
            </div>

            <div className={`border rounded-lg p-4 space-y-2 ${tc.surfaceElevated}`}>
              <div className={`text-xs font-bold ${tc.textPrimary}`}>
                {isAr ? 'آفاق Pre-Pump متعددة المدة (1M / 2M / 1Y)' : 'Pre-Pump Multi-Horizon (1M / 2M / 1Y)'}
              </div>
              {c.prePumpHorizons && c.prePumpHorizons.length > 0 ? (
                <div className="grid grid-cols-3 gap-2 text-xs">
                  {c.prePumpHorizons.map((h) => (
                    <div key={h.horizon} className={`border rounded p-2 ${tc.border}`}>
                      <div className="font-mono font-bold uppercase text-sky-400">{h.horizon}</div>
                      <div className="font-mono tabular-nums font-bold mt-0.5">{h.score}/100</div>
                      <div className={`text-[10px] mt-0.5 ${tc.textMuted}`}>
                        {isAr ? h.suitabilityAr : h.suitabilityEn}
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <div className={`text-xs ${tc.textMuted}`}>
                  {isAr
                    ? 'تقييم الآفاق اليومية (1M/2M/1Y) غير مرفق لهذه العملة في دورة الفحص الحالية (N/A).'
                    : 'Daily multi-horizon outlook (1M/2M/1Y) is not attached in this scan snapshot (N/A).'}
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Section C & D: Signal Timing + Entry & Risk + Display-Only Consistency Checks */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          <div className={`lg:col-span-5 border rounded-xl p-5 space-y-3 ${tc.surface}`}>
            <h4 className={`text-sm font-bold flex items-center gap-2 ${tc.textPrimary}`}>
              <Clock className="w-4 h-4 text-sky-400" />
              <span>{isAr ? 'ج. التوقيت وحالة الصلاحية' : 'C. Signal Timing & Freshness'}</span>
            </h4>
            <div className="space-y-2 text-xs">
              {[
                {
                  k: isAr ? 'وقت الاكتشاف / التحديث' : 'Discovery / Updated At',
                  v: formatDateTime(c.updatedAt, lang),
                },
                {
                  k: isAr ? 'إغلاق الشمعة المرجعية' : 'Closed Candle Time',
                  v: formatDateTime(c.candleCloseTime, lang),
                },
                {
                  k: isAr ? 'توقيت التأكيد (الأصلي)' : 'Confirmation Time',
                  v: c.originalConfirmed
                    ? formatDateTime(c.confirmationTimestamp, lang)
                    : isAr
                      ? 'غير مؤكد بعد (لا يوجد تأكيد أصلي)'
                      : 'Not Confirmed by source engine',
                },
                {
                  k: isAr ? 'انتهاء الصلاحية التقديري' : 'Estimated Expiration',
                  v: formatDateTime(c.expirationTimestamp, lang),
                },
                {
                  k: isAr ? 'المسافة للمقاومة' : 'Distance to Resistance',
                  v:
                    audit.distanceToResistancePct !== null
                      ? formatPct(audit.distanceToResistancePct)
                      : 'N/A',
                },
                {
                  k: isAr ? 'المسافة للدخول المخطط' : 'Distance to Planned Entry',
                  v:
                    audit.distanceToPlannedEntryPct !== null
                      ? `${formatPct(audit.distanceToPlannedEntryPct)} (${audit.entryRelationToPrice})`
                      : 'N/A',
                },
              ].map((row) => (
                <div
                  key={row.k}
                  className={`flex items-center justify-between gap-2 py-1.5 border-b ${tc.border}`}
                >
                  <span className={tc.textMuted}>{row.k}</span>
                  <span className={`font-mono tabular-nums ${tc.textPrimary}`}>{row.v}</span>
                </div>
              ))}
              <p className={`text-[11px] pt-1 ${tc.textMuted}`}>
                {isAr
                  ? 'لا يتم توليد أي عدّاد تنازلي وهمي لانطلاق السعر؛ يتم عرض الطوابع الزمنية الفعلية فقط.'
                  : 'Zero synthetic pump countdowns are displayed; only authentic engine & candle timestamps are shown.'}
              </p>
            </div>
          </div>

          <div className={`lg:col-span-7 border rounded-xl p-5 space-y-4 ${tc.surface}`}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h4 className={`text-sm font-bold ${tc.textPrimary}`}>
                {isAr
                  ? 'د. المستويات الأصلية + التدقيق المستقل (عرض فقط دون تعديل المصدر)'
                  : 'D. Original Source Levels & Display-Only Validation Audit'}
              </h4>
              <span
                className={`text-xs font-semibold ${
                  audit.levelsAuditPassed ? 'text-emerald-400' : 'text-rose-400'
                }`}
              >
                {audit.levelsAuditPassed
                  ? isAr
                    ? 'ترتيب المستويات سليم'
                    : 'Levels Ordering Valid'
                  : isAr
                    ? 'تعارض مكتشف في المستويات'
                    : 'Level Discrepancy Flagged'}
              </span>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 text-xs">
              {[
                {
                  k: isAr ? 'الدخول المخطط (المصدر)' : 'Source Entry',
                  v: c.sourceLevels.entryPrice ? `$${formatPrice(c.sourceLevels.entryPrice)}` : 'N/A',
                },
                {
                  k: isAr ? 'الإلغاء / الوقف (المصدر)' : 'Source Invalidation / SL',
                  v: c.sourceLevels.stopLoss ? `$${formatPrice(c.sourceLevels.stopLoss)}` : 'N/A',
                },
                {
                  k: 'TP1 / TP2 / TP3',
                  v:
                    c.sourceLevels.tp1 && c.sourceLevels.tp2 && c.sourceLevels.tp3
                      ? `${formatPrice(c.sourceLevels.tp1)} · ${formatPrice(c.sourceLevels.tp2)} · ${formatPrice(c.sourceLevels.tp3)}`
                      : 'N/A',
                },
                {
                  k: isAr ? 'R:R المصدر (غير معدل)' : 'Source R:R (Untouched)',
                  v: c.sourceLevels.riskRewardRatio !== null ? `${c.sourceLevels.riskRewardRatio}:1` : 'N/A',
                },
                {
                  k: isAr ? 'R:R المدقق مستقلاً (TP1)' : 'Audited R:R (TP1)',
                  v: audit.computedRrTp1 !== null ? `${audit.computedRrTp1}:1` : 'N/A',
                },
                {
                  k: isAr ? 'نسبة المخاطرة / العائد' : 'Risk% / TP1 Reward%',
                  v:
                    audit.computedRiskPct !== null && audit.computedRewardTp1Pct !== null
                      ? `-${audit.computedRiskPct}% / +${audit.computedRewardTp1Pct}%`
                      : 'N/A',
                },
              ].map((cell) => (
                <div key={cell.k} className={`border rounded-lg p-3 ${tc.surfaceElevated}`}>
                  <div className={`text-[11px] ${tc.textMuted}`}>{cell.k}</div>
                  <div className={`font-mono tabular-nums font-bold mt-1 ${tc.textPrimary}`}>
                    {cell.v}
                  </div>
                </div>
              ))}
            </div>

            {c.consistencyChecks.length > 0 && (
              <div className="space-y-2">
                <div className={`text-xs font-bold ${tc.textPrimary}`}>
                  {isAr ? 'ملاحظات الاتساق وجودة البيانات' : 'Display-Only Consistency & Data Quality Flags'}
                </div>
                {c.consistencyChecks.map((chk, idx) => (
                  <div
                    key={`${chk.code}-${idx}`}
                    className={`border rounded-lg p-3 text-xs flex items-start gap-2.5 ${
                      chk.severity === 'critical'
                        ? 'border-rose-500/40 bg-rose-500/10'
                        : chk.severity === 'warning'
                          ? 'border-amber-500/40 bg-amber-500/10'
                          : tc.surfaceElevated
                    }`}
                  >
                    {chk.severity === 'critical' ? (
                      <XCircle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
                    ) : (
                      <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                    )}
                    <div className="space-y-0.5">
                      <div className={`font-bold ${tc.textPrimary}`}>
                        {isAr ? chk.titleAr : chk.titleEn}
                      </div>
                      <div className={tc.textSecondary}>{isAr ? chk.detailAr : chk.detailEn}</div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Section E: Beginner Explanation */}
        <div className={`border rounded-xl p-5 space-y-3 ${tc.surface}`}>
          <h4 className={`text-sm font-bold ${tc.textPrimary}`}>
            {isAr ? 'هـ. الشرح المبسط للمبتدئ' : 'E. Beginner Decision Explanation'}
          </h4>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3 text-xs">
            <div className={`border rounded-lg p-3.5 space-y-1 ${tc.surfaceElevated}`}>
              <div className="font-bold text-sky-400">
                {isAr ? '1. ماذا تعني الإشارة؟' : '1. What does this setup mean?'}
              </div>
              <p className={tc.textSecondary}>
                {isAr
                  ? `العملة تمر حالياً بمرحلة (${stageMeta.labelAr}) عبر ${c.primaryEngineNameAr}. ${stageMeta.descAr}`
                  : `Pair is in (${stageMeta.labelEn}) per ${c.primaryEngineNameEn}. ${stageMeta.descEn}`}
              </p>
            </div>
            <div className={`border rounded-lg p-3.5 space-y-1 ${tc.surfaceElevated}`}>
              <div className="font-bold text-emerald-400">
                {isAr ? '2. ما الذي يؤكدها؟' : '2. What confirms it?'}
              </div>
              <p className={tc.textSecondary}>
                {c.originalConfirmed
                  ? isAr
                    ? 'تم تسجيل تأكيد إغلاق شمعة أعلى المقاومة مع حجم تداول داعم في المحرك الأصلي.'
                    : 'Closed-candle breakout confirmation has already triggered in the source engine.'
                  : isAr
                    ? 'إغلاق شمعة واضحة فوق المقاومة مع استمرار تفوق المشترين الفوريين (Taker Buy > 53%) وتوافق الإطار الأكبر.'
                    : 'Closed candle above resistance with sustained Taker Buy > 53% and higher-timeframe alignment.'}
              </p>
            </div>
            <div className={`border rounded-lg p-3.5 space-y-1 ${tc.surfaceElevated}`}>
              <div className="font-bold text-rose-400">
                {isAr ? '3. ما الذي يضعفها أو يلغيها؟' : '3. What weakens or invalidates it?'}
              </div>
              <p className={tc.textSecondary}>
                {isAr
                  ? `الهبوط دون مستوى الإلغاء (${c.sourceLevels.invalidationLevel ? formatPrice(c.sourceLevels.invalidationLevel) : 'N/A'}) أو تحول البيتكوين لحالة خطر أو ظهور جدران بيع وهمية.`
                  : `Closing below invalidation (${c.sourceLevels.invalidationLevel ? formatPrice(c.sourceLevels.invalidationLevel) : 'N/A'}), BTC risk-off turns, or divergence weakening.`}
              </p>
            </div>
          </div>
        </div>
      </div>
    );
  }

  // Otherwise render Module 2: Early Opportunity Radar
  return (
    <div className="space-y-5">
      <div className={`border rounded-xl p-4 space-y-4 ${tc.surface}`}>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className={`text-base font-bold ${tc.textPrimary}`}>
              {isAr
                ? 'رادار الفرص المبكرة — مصنف حسب دورة حياة الإشارة (8 مراحل)'
                : 'Early Opportunity Radar · 8-Stage Lifecycle Taxonomy'}
            </h3>
            <p className={`text-xs mt-0.5 ${tc.textMuted}`}>
              {isAr
                ? 'تُفصل المسافة للمقاومة عن المسافة للدخول المخطط، وتُخفى العناصر المستبعدة (REJECT) افتراضياً ما لم تفعل عرضها.'
                : 'Distance to resistance and distance to planned entry stay strictly separated; REJECT rows are hidden by default.'}
            </p>
          </div>

          <label className="inline-flex items-center gap-2 text-xs cursor-pointer">
            <input
              type="checkbox"
              checked={includeRejected}
              onChange={(e) => {
                onChangeIncludeRejected(e.target.checked);
                setPage(1);
              }}
              className="rounded border-slate-600"
            />
            <span className={tc.textSecondary}>
              {isAr ? 'إظهار المستبعدات (REJECT)' : 'Show REJECT items'}
            </span>
          </label>
        </div>

        {/* Lifecycle Quick Filter Tabs */}
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => {
              onChangeStageFilter('ALL');
              setPage(1);
            }}
            className={`px-2.5 py-1 rounded-md border text-xs font-medium ${
              stageFilter === 'ALL'
                ? 'border-sky-500 bg-sky-500/15 text-sky-400'
                : tc.chipNeutral
            }`}
          >
            {isAr ? `الكل (${candidates.length})` : `All (${candidates.length})`}
          </button>
          {ORDERED_STAGES.map((st) => {
            const meta = LIFECYCLE_META[st];
            const count = candidates.filter((x) => x.lifecycleStage === st).length;
            const active = stageFilter === st;
            return (
              <button
                key={st}
                type="button"
                onClick={() => {
                  onChangeStageFilter(st);
                  setPage(1);
                }}
                className={`px-2.5 py-1 rounded-md border text-xs font-medium transition-colors ${
                  active
                    ? theme === 'dark'
                      ? meta.toneDark
                      : meta.toneLight
                    : tc.chipNeutral
                }`}
              >
                {isAr ? meta.labelAr : meta.labelEn} ({count})
              </button>
            );
          })}
        </div>

        {/* Multi-column filters */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-2.5">
          <div className="relative">
            <Search className={`w-3.5 h-3.5 absolute top-2.5 ${isAr ? 'right-2.5' : 'left-2.5'} ${tc.textMuted}`} />
            <input
              type="text"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
              placeholder={isAr ? 'بحث بالرمز (BTCUSDT)...' : 'Search symbol...'}
              className={`w-full border rounded-lg py-1.5 text-xs ${isAr ? 'pr-8 pl-2.5' : 'pl-8 pr-2.5'} ${tc.input}`}
            />
          </div>

          <select
            value={tierFilter}
            onChange={(e) => {
              onChangeTierFilter(e.target.value as CandidateTier | 'ALL');
              setPage(1);
            }}
            className={`border rounded-lg px-2.5 py-1.5 text-xs ${tc.input}`}
          >
            <option value="ALL">{isAr ? 'كل الفئات (A/B/C)' : 'All Tiers'}</option>
            <option value="A">Tier A</option>
            <option value="B">Tier B</option>
            <option value="C">Tier C</option>
            <option value="REJECT">REJECT</option>
          </select>

          <select
            value={strategyFilter}
            onChange={(e) => {
              setStrategyFilter(e.target.value);
              setPage(1);
            }}
            className={`border rounded-lg px-2.5 py-1.5 text-xs ${tc.input}`}
          >
            <option value="ALL">{isAr ? 'كل المحركات' : 'All Strategies'}</option>
            {uniqueStrategies.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>

          <select
            value={timeframeFilter}
            onChange={(e) => {
              setTimeframeFilter(e.target.value);
              setPage(1);
            }}
            className={`border rounded-lg px-2.5 py-1.5 text-xs ${tc.input}`}
          >
            <option value="ALL">{isAr ? 'كل الأطر' : 'All Timeframes'}</option>
            {uniqueTimeframes.map((tf) => (
              <option key={tf} value={tf}>
                {tf}
              </option>
            ))}
          </select>

          <select
            value={freshnessFilter}
            onChange={(e) => {
              setFreshnessFilter(e.target.value);
              setPage(1);
            }}
            className={`border rounded-lg px-2.5 py-1.5 text-xs ${tc.input}`}
          >
            <option value="ALL">{isAr ? 'كل حالات الحداثة' : 'All Freshness'}</option>
            <option value="fresh">{isAr ? 'طازج (Fresh)' : 'Fresh'}</option>
            <option value="aging">{isAr ? 'متقدم بالعمر (Aging)' : 'Aging'}</option>
            <option value="stale">{isAr ? 'قديم (Stale)' : 'Stale'}</option>
          </select>

          <div className={`border rounded-lg px-2.5 py-1.5 flex items-center gap-2 text-xs ${tc.input}`}>
            <Filter className="w-3.5 h-3.5 shrink-0 text-sky-400" />
            <span className="shrink-0">{isAr ? 'أقل درجة:' : 'Min Score:'}</span>
            <input
              type="number"
              min={0}
              max={100}
              value={minScore}
              onChange={(e) => {
                setMinScore(Math.max(0, Math.min(100, Number(e.target.value) || 0)));
                setPage(1);
              }}
              className="w-full bg-transparent outline-none font-mono tabular-nums"
            />
          </div>
        </div>
      </div>

      {/* Responsive Table */}
      <div className={`border rounded-xl overflow-hidden ${tc.surface}`}>
        <div className="overflow-x-auto">
          <table className="w-full text-xs text-start border-collapse">
            <thead className={`border-b ${tc.tableHeader}`}>
              <tr>
                <th className="py-3 px-3 font-semibold text-start">{isAr ? 'العملة' : 'Symbol'}</th>
                <th className="py-3 px-3 font-semibold text-start">{isAr ? 'المرحلة / الفئة' : 'Stage / Tier'}</th>
                <th className="py-3 px-3 font-semibold text-start">{isAr ? 'المحرك والإطار' : 'Engine & TF'}</th>
                <th className="py-3 px-3 font-semibold text-end">{isAr ? 'الدرجة' : 'Score'}</th>
                <th className="py-3 px-3 font-semibold text-end">{isAr ? 'السعر / 24س' : 'Price / 24h'}</th>
                <th className="py-3 px-3 font-semibold text-end">{isAr ? 'للمقاومة' : 'To Resist.'}</th>
                <th className="py-3 px-3 font-semibold text-end">{isAr ? 'للدخول المخطط' : 'To Entry'}</th>
                <th className="py-3 px-3 font-semibold text-center">{isAr ? 'توافق المحركات' : 'Agreement'}</th>
                <th className="py-3 px-3 font-semibold text-center">{isAr ? 'الحداثة' : 'Freshness'}</th>
                <th className="py-3 px-3 font-semibold text-center">{isAr ? 'التفاصيل' : 'Analyze'}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/40">
              {pageRows.map((c) => {
                const stMeta = LIFECYCLE_META[c.lifecycleStage];
                const tMeta = TIER_META[c.tier];
                return (
                  <tr key={c.symbol} className={tc.tableRowHover}>
                    <td className="py-3 px-3">
                      <div className="font-mono font-bold text-sm">{c.symbol}</div>
                      <div className={`text-[11px] ${tc.textMuted}`}>
                        {formatCompactUsd(c.quoteVolume24hUsd ?? NaN)}
                        {c.spotEligibility !== 'eligible' && (
                          <span className="text-rose-400 ms-1.5 font-semibold">
                            · {c.spotEligibility}
                          </span>
                        )}
                      </div>
                    </td>

                    <td className="py-3 px-3 space-y-1">
                      <div
                        className={`inline-block px-2 py-0.5 rounded border text-[11px] font-semibold ${
                          theme === 'dark' ? stMeta.toneDark : stMeta.toneLight
                        }`}
                      >
                        {isAr ? stMeta.labelAr : stMeta.labelEn}
                      </div>
                      <div className="text-[11px] font-mono">
                        <span
                          className={`inline-block px-1.5 py-0.2 rounded border text-[10px] font-bold ${
                            theme === 'dark' ? tMeta.toneDark : tMeta.toneLight
                          }`}
                        >
                          {c.tier}
                        </span>
                        {c.hasCriticalDiscrepancy && (
                          <ShieldAlert className="w-3.5 h-3.5 text-rose-400 inline ms-1.5" />
                        )}
                        {!c.hasCriticalDiscrepancy && c.hasWarningDiscrepancy && (
                          <AlertTriangle className="w-3.5 h-3.5 text-amber-400 inline ms-1.5" />
                        )}
                      </div>
                    </td>

                    <td className="py-3 px-3">
                      <div className={`font-medium ${tc.textPrimary}`}>
                        {isAr ? c.primaryEngineNameAr : c.primaryEngineNameEn}
                      </div>
                      <div className={`text-[11px] font-mono ${tc.textMuted}`}>
                        {c.timeframe}
                        {c.confirmTimeframe ? ` / ${c.confirmTimeframe}` : ''} ·{' '}
                        {c.originalConfirmed ? (
                          <span className="text-emerald-400">
                            {isAr ? 'مؤكد' : 'Confirmed'}
                          </span>
                        ) : (
                          <span>{c.originalClassification}</span>
                        )}
                      </div>
                    </td>

                    <td className="py-3 px-3 text-end font-mono tabular-nums">
                      <div className={`font-bold text-sm ${tc.textPrimary}`}>
                        {c.originalScore !== null ? c.originalScore : 'N/A'}
                      </div>
                      <div className={`text-[11px] ${tc.textMuted}`}>
                        Conf: {c.preExplosionConfidencePct !== null ? `${c.preExplosionConfidencePct}%` : 'N/A'}
                      </div>
                    </td>

                    <td className="py-3 px-3 text-end font-mono tabular-nums">
                      <div className={tc.textPrimary}>
                        {c.price !== null ? `$${formatPrice(c.price)}` : 'N/A'}
                      </div>
                      <div
                        className={`text-[11px] ${
                          (c.priceChange24hPct ?? 0) >= 0 ? 'text-emerald-400' : 'text-rose-400'
                        }`}
                      >
                        {c.priceChange24hPct !== null ? formatPct(c.priceChange24hPct) : 'N/A'}
                      </div>
                    </td>

                    <td className="py-3 px-3 text-end font-mono tabular-nums">
                      {c.levelsAudit.distanceToResistancePct !== null
                        ? formatPct(c.levelsAudit.distanceToResistancePct)
                        : 'N/A'}
                    </td>

                    <td className="py-3 px-3 text-end font-mono tabular-nums">
                      {c.levelsAudit.distanceToPlannedEntryPct !== null
                        ? formatPct(c.levelsAudit.distanceToPlannedEntryPct)
                        : 'N/A'}
                    </td>

                    <td className="py-3 px-3 text-center font-mono tabular-nums">
                      <span className="text-emerald-400">+{c.agreeCount}</span>
                      <span className={tc.textMuted}> / </span>
                      <span className="text-rose-400">-{c.disagreeCount}</span>
                    </td>

                    <td className="py-3 px-3 text-center font-mono tabular-nums">
                      <div
                        className={`inline-flex items-center gap-1 text-[11px] ${
                          c.freshnessStatus === 'fresh'
                            ? 'text-emerald-400'
                            : c.freshnessStatus === 'aging'
                              ? 'text-amber-400'
                              : 'text-rose-400'
                        }`}
                      >
                        {c.freshnessStatus === 'fresh' && <CheckCircle2 className="w-3 h-3" />}
                        <span>{c.freshnessStatus}</span>
                      </div>
                      <div className={`text-[10px] ${tc.textMuted}`}>
                        {c.ageMinutes !== null ? `${c.ageMinutes}m` : 'N/A'}
                      </div>
                    </td>

                    <td className="py-3 px-3 text-center">
                      <button
                        type="button"
                        onClick={() => onSelectCandidate(c)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-sky-500/40 bg-sky-500/10 text-sky-400 hover:bg-sky-500/20 text-[11px] font-semibold"
                      >
                        <Eye className="w-3 h-3" />
                        <span>{isAr ? 'تحليل' : 'Inspect'}</span>
                      </button>
                    </td>
                  </tr>
                );
              })}

              {pageRows.length === 0 && (
                <tr>
                  <td colSpan={10} className={`py-8 text-center text-xs ${tc.textMuted}`}>
                    {isAr
                      ? 'لا توجد عملات مطابقة للمرشحات الحالية — جرب توسيع الفلاتر أو تشغيل فحص جديد.'
                      : 'No candidates match active filters — broaden filters or await next scan.'}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        {/* Pagination */}
        {filtered.length > pageSize && (
          <div className={`px-4 py-3 border-t flex items-center justify-between text-xs ${tc.border} ${tc.textMuted}`}>
            <span className="font-mono tabular-nums">
              {isAr
                ? `عرض ${pageRows.length} من ${filtered.length} · صفحة ${safePage}/${totalPages}`
                : `Showing ${pageRows.length} of ${filtered.length} · Page ${safePage}/${totalPages}`}
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={safePage <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                className={`p-1.5 rounded border disabled:opacity-40 ${tc.chipNeutral}`}
                aria-label="Previous Page"
              >
                <ChevronLeft className={`w-3.5 h-3.5 ${isAr ? 'rotate-180' : ''}`} />
              </button>
              <button
                type="button"
                disabled={safePage >= totalPages}
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                className={`p-1.5 rounded border disabled:opacity-40 ${tc.chipNeutral}`}
                aria-label="Next Page"
              >
                <ChevronRight className={`w-3.5 h-3.5 ${isAr ? 'rotate-180' : ''}`} />
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
