import {
  Activity,
  AlertTriangle,
  BarChart3,
  Check,
  Copy,
  Download,
  FlaskConical,
  Layers,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  SlidersHorizontal,
  TrendingDown,
  TrendingUp,
} from 'lucide-react';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { safeFetchJson } from '../engine/binanceClient.ts';
import { classifyLossCause } from '../engine/trainingAnalyzer.ts';
import type {
  AppliedRecommendationImpact,
  SettingsPrefillDraft,
  StrategyHealthVerdict,
  TrainingEnvironment,
  TrainingMetricsBucket,
  TrainingOverviewSummary,
  TrainingRecommendation,
  TrainingRecord,
  TrainingSimulationResult,
  TrainingSource,
} from '../engine/trainingTypes.ts';
import type { Language } from '../engine/types.ts';
import { formatDateTime, formatPrice } from '../utils/format.ts';

type TrainingTabId =
  | 'overview'
  | 'strategies'
  | 'winners_losers'
  | 'diagnostics'
  | 'recommendations';

interface StrategyTrainingViewProps {
  lang: Language;
  onOpenSettingsWithPrefill: (draft: SettingsPrefillDraft) => void;
}

function escapeCsvCell(val: unknown): string {
  const s = val === null || val === undefined ? '' : String(val);
  if (/[",\n\r]/.test(s)) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

function downloadBlobFile(filename: string, content: string, mime: string): void {
  try {
    const blob = new Blob([content], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  } catch {
    // Ignore restricted iframe download blocks
  }
}

function formatDurationShort(ms: number | null): string {
  if (ms === null || !Number.isFinite(ms)) return '—';
  const mins = Math.round(ms / 60_000);
  if (mins < 60) return `${mins}د`;
  const hrs = Math.floor(mins / 60);
  const rem = mins % 60;
  return `${hrs}س ${rem}د`;
}

const LOSS_CAUSE_AR: Record<string, string> = {
  late_entry: 'دخول متأخر',
  tight_stop: 'وقف ضيق',
  false_breakout: 'اختراق كاذب',
  weak_liquidity: 'سيولة ضعيفة',
  btc_reversal: 'عكس BTC',
  stagnant: 'راكد',
};

const SOURCE_LABELS_AR: Record<TrainingSource, string> = {
  pump: 'بامب / ما قبل الصعود',
  scalping_auto: 'سكالبينغ تلقائي',
  scalping_pinned: 'سكالبينغ مثبت',
  telegram_signal: 'إشارات تيليجرام',
  pre_explosion: 'رادار ما قبل الانفجار',
  whale_wall: 'جدران الحيتان و CVD',
  manual: 'يدوي',
  paper: 'Paper',
  live_testnet: 'Testnet',
  live_real: 'Binance الحقيقي',
};

const ENV_OPTIONS: Array<{ id: TrainingEnvironment | 'all_isolated'; labelAr: string; labelEn: string }> = [
  { id: 'all_isolated', labelAr: 'كل البيئات (مع عزل الإحصاء)', labelEn: 'All (Environment-Isolated)' },
  { id: 'live_real', labelAr: 'الحقيقي فقط (Live Real)', labelEn: 'Live Real Only' },
  { id: 'paper', labelAr: 'المحفظة الورقية (Paper)', labelEn: 'Paper Portfolio' },
  { id: 'live_testnet', labelAr: 'Testnet فقط', labelEn: 'Testnet Only' },
  { id: 'signal_tracking', labelAr: 'تتبع الإشارات (تيليجرام/ماسح)', labelEn: 'Signal Tracking' },
];

const WEEKDAYS_AR = ['الأحد', 'الإثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'];

export const StrategyTrainingView: React.FC<StrategyTrainingViewProps> = ({
  lang,
  onOpenSettingsWithPrefill,
}) => {
  const isAr = lang === 'ar';
  const [activeTab, setActiveTab] = useState<TrainingTabId>('overview');
  const [environment, setEnvironment] = useState<TrainingEnvironment | 'all_isolated'>('all_isolated');
  const [sourceFilter, setSourceFilter] = useState<TrainingSource | 'all'>('all');
  const [daysFilter, setDaysFilter] = useState<number>(0);

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [summary, setSummary] = useState<TrainingOverviewSummary | null>(null);
  const [recommendations, setRecommendations] = useState<TrainingRecommendation[]>([]);
  const [appliedImpacts, setAppliedImpacts] = useState<AppliedRecommendationImpact[]>([]);

  // Records tab pagination & filters
  const [records, setRecords] = useState<TrainingRecord[]>([]);
  const [recordsTotal, setRecordsTotal] = useState(0);
  const [recordsPage, setRecordsPage] = useState(1);
  const [recordsTotalPages, setRecordsTotalPages] = useState(1);
  const [recordOutcomeFilter, setRecordOutcomeFilter] = useState<'all' | 'win' | 'loss'>('all');
  const [recordSymbolFilter, setRecordSymbolFilter] = useState('');

  // Strategies sort
  const [stratSortField, setStratSortField] = useState<'expectancy' | 'winRate' | 'profitFactor' | 'count'>('expectancy');
  const [stratSortAsc, setStratSortAsc] = useState(false);

  // Simulation & copy feedback
  const [simulatingRecId, setSimulatingRecId] = useState<string | null>(null);
  const [simulationByRecId, setSimulationByRecId] = useState<Record<string, TrainingSimulationResult>>({});
  const [simulationErrorByRecId, setSimulationErrorByRecId] = useState<Record<string, string>>({});
  const [copiedRecId, setCopiedRecId] = useState<string | null>(null);
  const [loggingRecId, setLoggingRecId] = useState<string | null>(null);
  const [actionFeedback, setActionFeedback] = useState<string | null>(null);

  const fetchSummaryAndRecs = useCallback(
    async (silent = false) => {
      if (!silent) setLoading(true);
      else setRefreshing(true);
      setErrorMsg(null);
      try {
        const qs = new URLSearchParams({
          environment,
          source: sourceFilter,
          ...(daysFilter > 0 ? { days: String(daysFilter) } : {}),
        }).toString();

        const [sumRes, recRes] = await Promise.all([
          safeFetchJson<{ ok: boolean; summary?: TrainingOverviewSummary; error?: string }>(
            `/api/training/summary?${qs}`
          ),
          safeFetchJson<{
            ok: boolean;
            recommendations?: TrainingRecommendation[];
            appliedImpacts?: AppliedRecommendationImpact[];
            error?: string;
          }>(`/api/training/recommendations?environment=${encodeURIComponent(environment)}`),
        ]);

        if (!sumRes.ok || !sumRes.data?.summary) {
          throw new Error(sumRes.error || sumRes.data?.error || 'Failed to load training summary');
        }
        setSummary(sumRes.data.summary);

        if (recRes.ok && recRes.data) {
          setRecommendations(recRes.data.recommendations || []);
          setAppliedImpacts(recRes.data.appliedImpacts || []);
        }
      } catch (err) {
        setErrorMsg(
          err instanceof Error
            ? err.message
            : isAr
              ? 'تعذر تحميل بيانات تدريب الاستراتيجيات'
              : 'Failed loading strategy training data'
        );
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [environment, sourceFilter, daysFilter, isAr]
  );

  const fetchRecordsPage = useCallback(
    async (targetPage = recordsPage) => {
      try {
        const qs = new URLSearchParams({
          environment,
          source: sourceFilter,
          outcome: recordOutcomeFilter,
          page: String(targetPage),
          pageSize: '20',
          ...(daysFilter > 0 ? { days: String(daysFilter) } : {}),
          ...(recordSymbolFilter.trim() ? { symbol: recordSymbolFilter.trim().toUpperCase() } : {}),
        }).toString();

        const res = await safeFetchJson<{
          ok: boolean;
          records?: TrainingRecord[];
          total?: number;
          page?: number;
          totalPages?: number;
        }>(`/api/training/records?${qs}`);

        if (res.ok && res.data) {
          setRecords(res.data.records || []);
          setRecordsTotal(res.data.total ?? 0);
          setRecordsPage(res.data.page ?? 1);
          setRecordsTotalPages(res.data.totalPages ?? 1);
        }
      } catch {
        // Handled cleanly
      }
    },
    [environment, sourceFilter, daysFilter, recordOutcomeFilter, recordSymbolFilter, recordsPage]
  );

  useEffect(() => {
    void fetchSummaryAndRecs(false);
  }, [fetchSummaryAndRecs]);

  useEffect(() => {
    void fetchRecordsPage(1);
  }, [environment, sourceFilter, daysFilter, recordOutcomeFilter, recordSymbolFilter]);

  const sortedStrategies = useMemo(() => {
    if (!summary) return [];
    const list = [...summary.byStrategy];
    list.sort((a, b) => {
      const val = (item: StrategyHealthVerdict) => {
        if (stratSortField === 'winRate') return item.metrics.winRatePct ?? -999;
        if (stratSortField === 'profitFactor') return item.metrics.profitFactor ?? -999;
        if (stratSortField === 'count') return item.metrics.count;
        return item.metrics.expectancyPct ?? -999;
      };
      return stratSortAsc ? val(a) - val(b) : val(b) - val(a);
    });
    return list;
  }, [summary, stratSortField, stratSortAsc]);

  const handleSortStrategy = (field: 'expectancy' | 'winRate' | 'profitFactor' | 'count') => {
    if (stratSortField === field) {
      setStratSortAsc((v) => !v);
    } else {
      setStratSortField(field);
      setStratSortAsc(false);
    }
  };

  const handleSimulateRecommendation = async (rec: TrainingRecommendation) => {
    const simCfg = rec.simulationConfig || {
      symbol: summary?.bySymbol[0]?.key || 'SOLUSDT',
      timeframe: summary?.byTimeframe[0]?.key || '15m',
      strategy:
        rec.strategyKey === 'all' ? 'scalpingExplosion' : rec.strategyKey,
      baselineMinScore: 72,
      proposedMinScore:
        rec.suggestedPaperPatch?.minEntryScore ?? 78,
      baselineSlPct: 1.5,
      proposedSlPct: rec.suggestedPaperPatch?.stopLossPct ?? 1.5,
    };

    setSimulatingRecId(rec.id);
    setSimulationErrorByRecId((prev) => {
      const next = { ...prev };
      delete next[rec.id];
      return next;
    });

    try {
      const res = await safeFetchJson<{
        ok: boolean;
        simulation?: TrainingSimulationResult;
        error?: string;
      }>('/api/training/simulate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          recommendationId: rec.id,
          ...simCfg,
          lookbackBars: 400,
        }),
      });
      if (!res.ok || !res.data?.simulation) {
        throw new Error(res.error || res.data?.error || 'Simulation failed');
      }
      setSimulationByRecId((prev) => ({
        ...prev,
        [rec.id]: res.data!.simulation!,
      }));
    } catch (err) {
      setSimulationErrorByRecId((prev) => ({
        ...prev,
        [rec.id]:
          err instanceof Error
            ? err.message
            : isAr
              ? 'تعذر تشغيل الاختبار التاريخي للاقتراح'
              : 'Failed running simulation',
      }));
    } finally {
      setSimulatingRecId(null);
    }
  };

  const handleCopyPreset = async (rec: TrainingRecommendation) => {
    const payload = {
      recommendationId: rec.id,
      title: rec.titleAr,
      paramKey: rec.paramKey,
      current: rec.currentParamLabel,
      proposed: rec.proposedParamLabel,
      paperConfigPatch: rec.suggestedPaperPatch || null,
      scannerSettingsPatch: rec.suggestedScannerPatch || null,
      disclaimer: rec.disclaimerAr,
    };
    try {
      await navigator.clipboard.writeText(JSON.stringify(payload, null, 2));
      setCopiedRecId(rec.id);
      setTimeout(() => {
        setCopiedRecId((cur) => (cur === rec.id ? null : cur));
      }, 2000);
    } catch {
      // Ignore clipboard failure
    }
  };

  const handleMarkAppliedManually = async (rec: TrainingRecommendation) => {
    setLoggingRecId(rec.id);
    setActionFeedback(null);
    try {
      const res = await safeFetchJson<{ ok: boolean; error?: string }>(
        '/api/training/recommendations/applied',
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            recommendationId: rec.id,
            strategyKey: rec.strategyKey,
            titleAr: rec.titleAr,
            paramKey: rec.paramKey,
            previousValue: rec.currentParamLabel,
            appliedValue: rec.proposedParamLabel,
          }),
        }
      );
      if (!res.ok) throw new Error(res.error || 'Failed logging applied change');
      setActionFeedback(
        isAr
          ? `تم تسجيل تطبيق التوصية يدوياً في سجل المتابعة لقياس الأثر اللاحق.`
          : 'Recorded manual recommendation application for post-change impact tracking.'
      );
      await fetchSummaryAndRecs(true);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to log');
    } finally {
      setLoggingRecId(null);
    }
  };

  const exportStrategies = (format: 'csv' | 'json') => {
    if (!summary) return;
    if (format === 'json') {
      downloadBlobFile(
        `strategy-training-strategies-${environment}.json`,
        JSON.stringify(sortedStrategies, null, 2),
        'application/json'
      );
      return;
    }
    const headers = [
      'Rank',
      'StrategyKey',
      'LabelAr',
      'VerdictAr',
      'TradesCount',
      'SufficientSample',
      'WinRatePct',
      'CI95LowPct',
      'CI95HighPct',
      'AvgWinPct',
      'AvgLossPct',
      'ProfitFactor',
      'ExpectancyPct',
      'MaxDrawdownPct',
      'TargetHitRatePct',
      'NetPnlPct',
    ];
    const rows = sortedStrategies.map((s) =>
      [
        s.rank,
        s.strategyKey,
        s.labelAr,
        s.actionLabelAr,
        s.metrics.count,
        s.metrics.sufficientSample,
        s.metrics.winRatePct ?? '',
        s.metrics.ciLow95Pct ?? '',
        s.metrics.ciHigh95Pct ?? '',
        s.metrics.avgWinPct ?? '',
        s.metrics.avgLossPct ?? '',
        s.metrics.profitFactor ?? '',
        s.metrics.expectancyPct ?? '',
        s.metrics.maxDrawdownPct ?? '',
        s.metrics.targetHitRatePct ?? '',
        s.metrics.netPnlPct,
      ]
        .map(escapeCsvCell)
        .join(',')
    );
    downloadBlobFile(
      `strategy-training-strategies-${environment}.csv`,
      [headers.join(','), ...rows].join('\n'),
      'text/csv;charset=utf-8'
    );
  };

  const exportRecords = (format: 'csv' | 'json') => {
    if (format === 'json') {
      downloadBlobFile(
        `strategy-training-records-${environment}-p${recordsPage}.json`,
        JSON.stringify(records, null, 2),
        'application/json'
      );
      return;
    }
    const headers = [
      'Symbol',
      'Source',
      'Environment',
      'Strategy',
      'Timeframe',
      'EntryTime',
      'ExitTime',
      'EntryPrice',
      'ExitPrice',
      'NetPnlPct',
      'ExitReason',
      'Score',
      'BtcRegime',
      'MTF',
    ];
    const rows = records.map((r) =>
      [
        r.symbol,
        r.source,
        r.environment,
        r.strategyKey,
        r.timeframe,
        new Date(r.entryTime).toISOString(),
        new Date(r.exitTime).toISOString(),
        r.entryPrice,
        r.exitPrice,
        r.netPnlPct,
        r.exitReason,
        r.entryContext.score ?? '',
        r.entryContext.btcRegime,
        r.entryContext.mtfAligned ?? '',
      ]
        .map(escapeCsvCell)
        .join(',')
    );
    downloadBlobFile(
      `strategy-training-records-${environment}-p${recordsPage}.csv`,
      [headers.join(','), ...rows].join('\n'),
      'text/csv;charset=utf-8'
    );
  };

  const exportRecommendations = (format: 'csv' | 'json') => {
    if (format === 'json') {
      downloadBlobFile(
        `strategy-training-recommendations-${environment}.json`,
        JSON.stringify({ recommendations, appliedImpacts }, null, 2),
        'application/json'
      );
      return;
    }
    const headers = [
      'ID',
      'Strategy',
      'Environment',
      'Type',
      'TitleAr',
      'CurrentParam',
      'ProposedParam',
      'SampleSize',
      'ConfidencePct',
      'OosBeforeExpectancyPct',
      'OosAfterExpectancyPct',
      'Disclaimer',
    ];
    const rows = recommendations.map((r) =>
      [
        r.id,
        r.strategyKey,
        r.environment,
        r.type,
        r.titleAr,
        r.currentParamLabel,
        r.proposedParamLabel,
        r.sampleSize,
        r.confidencePct,
        r.beforeOos?.expectancyPct ?? '',
        r.afterOos?.expectancyPct ?? '',
        r.disclaimerAr,
      ]
        .map(escapeCsvCell)
        .join(',')
    );
    downloadBlobFile(
      `strategy-training-recommendations-${environment}.csv`,
      [headers.join(','), ...rows].join('\n'),
      'text/csv;charset=utf-8'
    );
  };

  const renderEquitySvg = () => {
    const pts = summary?.equityCurve || [];
    if (pts.length < 2) {
      return (
        <div className="h-44 flex items-center justify-center text-xs text-slate-500 border border-dashed border-[#1B2942] rounded-lg">
          {isAr
            ? 'لا توجد صفقات مغلقة كافية لرسم منحنى الرصيد التراكمي بعد.'
            : 'Not enough closed records to render cumulative curve yet.'}
        </div>
      );
    }
    const width = 760;
    const height = 170;
    const padX = 16;
    const padY = 16;
    const vals = pts.map((p) => p.cumulativePct);
    const minV = Math.min(0, ...vals);
    const maxV = Math.max(0.5, ...vals);
    const span = Math.max(0.5, maxV - minV);

    const toX = (idx: number) =>
      padX + (idx / Math.max(1, pts.length - 1)) * (width - padX * 2);
    const toY = (v: number) =>
      height - padY - ((v - minV) / span) * (height - padY * 2);

    const pathD = pts
      .map((p, idx) => `${idx === 0 ? 'M' : 'L'} ${toX(idx).toFixed(1)} ${toY(p.cumulativePct).toFixed(1)}`)
      .join(' ');
    const zeroY = toY(0);
    const lastVal = vals[vals.length - 1];
    const strokeCol = lastVal >= 0 ? '#10B981' : '#EF4444';

    return (
      <div className="w-full overflow-hidden">
        <svg viewBox={`0 0 ${width} ${height}`} className="w-full h-44">
          <line
            x1={padX}
            y1={zeroY}
            x2={width - padX}
            y2={zeroY}
            stroke="#1E2D47"
            strokeDasharray="4 4"
            strokeWidth="1"
          />
          <path d={pathD} fill="none" stroke={strokeCol} strokeWidth="2.2" />
          <circle
            cx={toX(pts.length - 1)}
            cy={toY(lastVal)}
            r="4"
            fill={strokeCol}
          />
        </svg>
        <div className="flex items-center justify-between text-[11px] font-mono tabular-nums text-slate-400 px-1 pt-1 border-t border-[#152036]">
          <span>{formatDateTime(pts[0].ts, lang)}</span>
          <span className={lastVal >= 0 ? 'text-[#10B981] font-bold' : 'text-[#EF4444] font-bold'}>
            {lastVal >= 0 ? '+' : ''}
            {lastVal.toFixed(2)}% ({pts.length} {isAr ? 'صفقة' : 'trades'})
          </span>
          <span>{formatDateTime(pts[pts.length - 1].ts, lang)}</span>
        </div>
      </div>
    );
  };

  if (loading && !summary) {
    return (
      <div className="space-y-4">
        <div className="bg-[#0B1220] border border-[#1B2942] rounded-xl p-5 animate-pulse space-y-3">
          <div className="h-5 w-64 bg-[#162238] rounded" />
          <div className="h-4 w-96 bg-[#131E34] rounded" />
        </div>
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="h-24 bg-[#0B1220] border border-[#1B2942] rounded-xl animate-pulse" />
          ))}
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {/* Header & Mandatory Read-Only + Non-Guarantee Banner */}
      <section className="bg-[#0B1220] border border-[#1B2942] rounded-xl p-4 sm:p-5 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <FlaskConical className="w-5 h-5 text-[#F0B90B] shrink-0" />
              <h1 className="text-base sm:text-lg font-bold text-white">
                {isAr ? 'تدريب الاستراتيجيات والتحليل الإحصائي' : 'Strategy Training & Quantitative Diagnostics'}
              </h1>
              <span className="px-2 py-0.5 rounded bg-[#162238] border border-[#283B5E] text-[10px] font-semibold text-[#38BDF8]">
                {isAr ? 'قراءة وتحليل واقتراح فقط' : 'Read & Analyze Only'}
              </span>
            </div>
            <p className="text-xs text-slate-400">
              {isAr
                ? 'توحيد نتائج كل مصادر النظام، كشف أسباب الخسائر، مقارنة الفائزة بالخاسرة، واختبار الاقتراحات قبل أي تعديل يدوي.'
                : 'Unifies all system outcomes, diagnoses loss causes, compares winners vs losers, and tests OOS recommendations prior to manual review.'}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              value={environment}
              onChange={(e) =>
                setEnvironment(e.target.value as TrainingEnvironment | 'all_isolated')
              }
              aria-label="Environment Scope"
              className="bg-[#060A13] border border-[#1B2942] rounded-lg px-3 py-1.5 text-xs text-white"
            >
              {ENV_OPTIONS.map((opt) => (
                <option key={opt.id} value={opt.id}>
                  {isAr ? opt.labelAr : opt.labelEn}
                </option>
              ))}
            </select>

            <select
              value={sourceFilter}
              onChange={(e) =>
                setSourceFilter(e.target.value as TrainingSource | 'all')
              }
              aria-label="Source Filter"
              className="bg-[#060A13] border border-[#1B2942] rounded-lg px-3 py-1.5 text-xs text-slate-200"
            >
              <option value="all">{isAr ? 'كل المصادر' : 'All Sources'}</option>
              {(Object.keys(SOURCE_LABELS_AR) as TrainingSource[]).map((src) => (
                <option key={src} value={src}>
                  {SOURCE_LABELS_AR[src]}
                </option>
              ))}
            </select>

            <select
              value={daysFilter}
              onChange={(e) => setDaysFilter(Number(e.target.value))}
              aria-label="Period Filter"
              className="bg-[#060A13] border border-[#1B2942] rounded-lg px-3 py-1.5 text-xs text-slate-200 font-mono"
            >
              <option value={0}>{isAr ? 'كامل السجل' : 'All Time'}</option>
              <option value={7}>{isAr ? 'آخر 7 أيام' : 'Last 7d'}</option>
              <option value={30}>{isAr ? 'آخر 30 يوماً' : 'Last 30d'}</option>
              <option value={90}>{isAr ? 'آخر 90 يوماً' : 'Last 90d'}</option>
            </select>

            <button
              type="button"
              disabled={refreshing}
              onClick={() => void fetchSummaryAndRecs(true)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#162238] hover:bg-[#1E2E4A] border border-[#283B5E] text-xs font-semibold text-white whitespace-nowrap shrink-0"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} />
              <span>{isAr ? 'تحديث وتجميع' : 'Sync & Refresh'}</span>
            </button>
          </div>
        </div>

        {/* Strict Environment Isolation & Non-Guarantee Strip */}
        <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-[#152036] text-[11px]">
          <div className="flex items-center gap-2 text-amber-200">
            <ShieldAlert className="w-4 h-4 text-[#F0B90B] shrink-0" />
            <span>
              {summary?.disclaimerAr ||
                'الأداء السابق لا يضمن النتائج المستقبلية. القسم للقراءة والتحليل ولا يطبق أي تعديل ولا ينفذ أوامر تلقائياً.'}
            </span>
          </div>
          {summary && (
            <div className="flex items-center gap-3 font-mono tabular-nums text-slate-300">
              <span>
                {isAr ? 'الحقيقي المعزول:' : 'Isolated Real:'}{' '}
                <strong className="text-[#10B981]">{summary.isolatedLiveRealCount}</strong>
              </span>
              <span>
                {isAr ? 'الورقي/Testnet:' : 'Paper/Testnet:'}{' '}
                <strong className="text-[#38BDF8]">{summary.isolatedTestnetPaperCount}</strong>
              </span>
              {summary.lastCollectedAt && (
                <span className="text-slate-400">
                  {isAr ? 'آخر تجميع:' : 'Synced:'} {formatDateTime(summary.lastCollectedAt, lang)}
                </span>
              )}
            </div>
          )}
        </div>

        {/* Sub-Tabs */}
        <div className="flex flex-wrap gap-1.5 pt-2">
          {(
            [
              ['overview', isAr ? 'نظرة عامة' : 'Overview'],
              ['strategies', isAr ? 'الاستراتيجيات' : 'Strategies'],
              ['winners_losers', isAr ? 'الرابحة والخاسرة' : 'Winners & Losers'],
              ['diagnostics', isAr ? 'التشخيص' : 'Diagnostics'],
              ['recommendations', isAr ? `التوصيات (${recommendations.length})` : `Recommendations (${recommendations.length})`],
            ] as Array<[TrainingTabId, string]>
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setActiveTab(id)}
              className={`px-3.5 py-2 rounded-lg text-xs font-bold border transition-colors whitespace-nowrap shrink-0 ${
                activeTab === id
                  ? 'bg-[#F0B90B] text-[#060A13] border-[#F0B90B]'
                  : 'bg-[#060A13] text-slate-300 border-[#1B2942] hover:border-[#2E4670]'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </section>

      {errorMsg && (
        <div className="p-3.5 rounded-xl bg-rose-950/30 border border-rose-500/40 text-xs text-rose-200 flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}

      {actionFeedback && (
        <div className="p-3.5 rounded-xl bg-emerald-950/30 border border-emerald-500/40 text-xs text-emerald-200 flex items-center gap-2">
          <ShieldCheck className="w-4 h-4 text-[#10B981] shrink-0" />
          <span>{actionFeedback}</span>
        </div>
      )}

      {/* Insufficient Sample Warning (< 30 closed records) */}
      {summary && !summary.sufficientForJudgment && (
        <section className="bg-[#0B1220] border border-[#F0B90B]/40 rounded-xl p-4 flex flex-wrap items-center justify-between gap-3 text-xs">
          <div className="flex items-start gap-2.5">
            <AlertTriangle className="w-4 h-4 text-[#F0B90B] mt-0.5 shrink-0" />
            <div>
              <div className="font-bold text-[#F0B90B]">
                {isAr
                  ? `البيانات غير كافية للحكم الإحصائي (${summary.totalClosedRecords} / ${summary.minRequiredSample} صفقة)`
                  : `Insufficient Sample (${summary.totalClosedRecords}/${summary.minRequiredSample})`}
              </div>
              <p className="text-slate-300 mt-0.5">
                {isAr
                  ? 'للحماية من الخداع الإحصائي، يحجب المحرك إصدار توصيات تعديل أو أحكام قاطعة حتى تتوفر 30 صفقة مغلقة على الأقل في النطاق المحدد.'
                  : 'To prevent statistical deception, parameter recommendations are locked until at least 30 closed records exist.'}
              </p>
            </div>
          </div>
          <span className="font-mono tabular-nums font-bold text-white bg-[#060A13] border border-[#1B2942] px-3 py-1.5 rounded-lg">
            {summary.totalClosedRecords} / {summary.minRequiredSample}
          </span>
        </section>
      )}

      {/* TAB 1: OVERVIEW */}
      {activeTab === 'overview' && summary && (
        <div className="space-y-5">
          {/* Primary 4 KPI Cards */}
          <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
            <div className="bg-[#0B1220] border border-[#1B2942] rounded-xl p-4 space-y-1">
              <div className="text-xs text-slate-400">
                {isAr ? 'صافي العائد التراكمي' : 'Net Cumulative Return'}
              </div>
              <div
                className={`text-2xl font-bold font-mono tabular-nums ${
                  summary.overall.netPnlPct >= 0 ? 'text-[#10B981]' : 'text-[#EF4444]'
                }`}
              >
                {summary.overall.netPnlPct >= 0 ? '+' : ''}
                {summary.overall.netPnlPct.toFixed(2)}%
              </div>
              <div className="text-[11px] font-mono tabular-nums text-slate-400">
                {summary.overall.netPnlUsd !== null
                  ? `USD: ${summary.overall.netPnlUsd >= 0 ? '+' : ''}$${summary.overall.netPnlUsd.toFixed(2)}`
                  : `${summary.overall.count} ${isAr ? 'سجل مغلق' : 'closed records'}`}
              </div>
            </div>

            <div className="bg-[#0B1220] border border-[#1B2942] rounded-xl p-4 space-y-1">
              <div className="text-xs text-slate-400">
                {isAr ? 'نسبة النجاح (فاصل ثقة 95%)' : 'Win Rate (95% Wilson CI)'}
              </div>
              {summary.overall.sufficientSample ? (
                <>
                  <div className="text-2xl font-bold font-mono tabular-nums text-white">
                    {summary.overall.winRatePct?.toFixed(1)}%
                  </div>
                  <div className="text-[11px] font-mono tabular-nums text-[#38BDF8]">
                    CI95: [{summary.overall.ciLow95Pct}% – {summary.overall.ciHigh95Pct}%]
                  </div>
                </>
              ) : (
                <>
                  <div className="text-lg font-bold text-[#F0B90B]">
                    {isAr ? 'غير كافٍ للحكم' : 'Insufficient'}
                  </div>
                  <div className="text-[11px] font-mono tabular-nums text-slate-400">
                    {summary.overall.winsCount} / {summary.overall.count} ({summary.overall.winRatePct ?? 0}% {isAr ? 'أولي' : 'raw'})
                  </div>
                </>
              )}
            </div>

            <div className="bg-[#0B1220] border border-[#1B2942] rounded-xl p-4 space-y-1">
              <div className="text-xs text-slate-400">
                {isAr ? 'Profit Factor والتوقع الصافي' : 'Profit Factor & Expectancy'}
              </div>
              <div className="text-2xl font-bold font-mono tabular-nums text-white">
                {summary.overall.sufficientSample
                  ? summary.overall.profitFactor?.toFixed(2) ?? '—'
                  : isAr
                    ? 'غير كافٍ'
                    : 'N/A'}
              </div>
              <div className="text-[11px] font-mono tabular-nums text-slate-400">
                {isAr ? 'التوقع:' : 'Exp:'}{' '}
                {summary.overall.expectancyPct !== null
                  ? `${summary.overall.expectancyPct >= 0 ? '+' : ''}${summary.overall.expectancyPct.toFixed(3)}%`
                  : '—'}
              </div>
            </div>

            <div className="bg-[#0B1220] border border-[#1B2942] rounded-xl p-4 space-y-1">
              <div className="text-xs text-slate-400">
                {isAr ? 'أقصى تراجع ومتوسط المدة' : 'Max Drawdown & Avg Duration'}
              </div>
              <div className="text-2xl font-bold font-mono tabular-nums text-[#EF4444]">
                {summary.overall.maxDrawdownPct !== null
                  ? `-${summary.overall.maxDrawdownPct.toFixed(2)}%`
                  : '—'}
              </div>
              <div className="text-[11px] font-mono tabular-nums text-slate-400">
                {isAr ? 'متوسط المدة:' : 'Avg Hold:'}{' '}
                {formatDurationShort(summary.overall.avgDurationMs)}
              </div>
            </div>
          </section>

          {/* Cumulative Equity Curve */}
          <section className="bg-[#0B1220] border border-[#1B2942] rounded-xl p-4 sm:p-5 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-sm font-bold text-white">
                {isAr ? 'منحنى الرصيد التراكمي بعد الرسوم (%)' : 'Cumulative Net Return Curve (%)'}
              </h2>
              <span className="text-[11px] font-mono tabular-nums text-slate-400">
                {summary.overall.count} {isAr ? 'صفقة مغلقة' : 'closed trades'}
              </span>
            </div>
            {renderEquitySvg()}
          </section>

          {/* Source Breakdown Cards */}
          <section className="space-y-3">
            <h2 className="text-sm font-bold text-white">
              {isAr ? 'الأداء حسب المصدر (معزول حسب نوع التنفيذ)' : 'Performance by Source'}
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
              {summary.bySource.map((src) => (
                <div
                  key={src.key}
                  className="bg-[#0B1220] border border-[#1B2942] rounded-xl p-3.5 space-y-2"
                >
                  <div className="flex items-center justify-between gap-1.5">
                    <span className="text-xs font-bold text-white truncate">{src.labelAr}</span>
                    <span className="font-mono tabular-nums text-[11px] text-slate-400">
                      {src.count}
                    </span>
                  </div>
                  {src.count === 0 ? (
                    <div className="text-[11px] text-slate-500">
                      {isAr ? 'لا توجد صفقات مغلقة' : 'No closed records'}
                    </div>
                  ) : !src.sufficientSample ? (
                    <div className="space-y-1">
                      <div className="text-xs font-semibold text-[#F0B90B]">
                        {isAr ? 'غير كافٍ للحكم' : 'Insufficient'} ({src.count}/30)
                      </div>
                      <div className="text-[11px] font-mono tabular-nums text-slate-400">
                        {isAr ? 'الصافي الأولي:' : 'Raw:'}{' '}
                        {src.netPnlPct >= 0 ? '+' : ''}
                        {src.netPnlPct.toFixed(2)}%
                      </div>
                    </div>
                  ) : (
                    <div className="space-y-1 text-[11px] font-mono tabular-nums">
                      <div className="flex items-center justify-between">
                        <span className="text-slate-400">{isAr ? 'النجاح' : 'Win%'}</span>
                        <span className="text-white font-bold">{src.winRatePct}%</span>
                      </div>
                      <div className="flex items-center justify-between">
                        <span className="text-slate-400">CI95</span>
                        <span className="text-[#38BDF8]">
                          [{src.ciLow95Pct}–{src.ciHigh95Pct}%]
                        </span>
                      </div>
                      <div className="flex items-center justify-between">
                        <span className="text-slate-400">{isAr ? 'الصافي' : 'Net'}</span>
                        <span
                          className={
                            src.netPnlPct >= 0 ? 'text-[#10B981] font-bold' : 'text-[#EF4444] font-bold'
                          }
                        >
                          {src.netPnlPct >= 0 ? '+' : ''}
                          {src.netPnlPct.toFixed(2)}%
                        </span>
                      </div>
                    </div>
                  )}
                </div>
              ))}
            </div>
          </section>
        </div>
      )}

      {/* TAB 2: STRATEGIES */}
      {activeTab === 'strategies' && summary && (
        <div className="space-y-5">
          <section className="bg-[#0B1220] border border-[#1B2942] rounded-xl p-4 sm:p-5 space-y-3.5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-sm font-bold text-white">
                  {isAr ? 'ترتيب ومقارنة الاستراتيجيات (مع فاصل ثقة 95%)' : 'Strategy Expectancy Ranking & Health'}
                </h2>
                <p className="text-[11px] text-slate-400">
                  {isAr
                    ? 'أي استراتيجية أقل من 30 صفقة تظهر بحالة «اجمع بيانات أكثر» ولا يدخل تصنيفها في المقارنة القطعية.'
                    : 'Strategies under 30 closed trades remain in Collect More Data state.'}
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => exportStrategies('csv')}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#060A13] border border-[#1B2942] hover:border-[#F0B90B]/50 text-xs text-slate-200"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>CSV</span>
                </button>
                <button
                  type="button"
                  onClick={() => exportStrategies('json')}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#060A13] border border-[#1B2942] hover:border-[#F0B90B]/50 text-xs text-slate-200"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>JSON</span>
                </button>
              </div>
            </div>

            {sortedStrategies.length === 0 ? (
              <div className="py-10 text-center text-xs text-slate-500">
                {isAr ? 'لا توجد بيانات استراتيجيات مغلقة في هذا النطاق بعد.' : 'No closed strategy records in this scope.'}
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-xs">
                  <thead>
                    <tr className="text-slate-400 border-b border-[#1B2942]">
                      <th className="py-2.5 text-start">#</th>
                      <th className="py-2.5 text-start">{isAr ? 'الاستراتيجية' : 'Strategy'}</th>
                      <th className="py-2.5 text-start">{isAr ? 'الحكم' : 'Verdict'}</th>
                      <th className="py-2.5 text-end">
                        <button type="button" onClick={() => handleSortStrategy('count')} className="hover:text-white">
                          {isAr ? 'العيّنة' : 'Sample'}
                        </button>
                      </th>
                      <th className="py-2.5 text-end">
                        <button type="button" onClick={() => handleSortStrategy('winRate')} className="hover:text-white">
                          {isAr ? 'نسبة النجاح (CI95)' : 'Win % (CI95)'}
                        </button>
                      </th>
                      <th className="py-2.5 text-end">
                        <button type="button" onClick={() => handleSortStrategy('profitFactor')} className="hover:text-white">
                          PF
                        </button>
                      </th>
                      <th className="py-2.5 text-end">
                        <button type="button" onClick={() => handleSortStrategy('expectancy')} className="hover:text-white">
                          {isAr ? 'التوقع' : 'Expectancy'}
                        </button>
                      </th>
                      <th className="py-2.5 text-end">{isAr ? 'أقصى تراجع' : 'Max DD'}</th>
                      <th className="py-2.5 text-end">{isAr ? 'بلوغ الهدف' : 'Target%'}</th>
                      <th className="py-2.5 text-end">{isAr ? 'متوسط المدة' : 'Avg Hold'}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#152036]">
                    {sortedStrategies.map((s) => {
                      const actionTone =
                        s.action === 'enable'
                          ? 'text-[#10B981] bg-[#10B981]/10 border-[#10B981]/30'
                          : s.action === 'pause'
                            ? 'text-[#EF4444] bg-[#EF4444]/10 border-[#EF4444]/30'
                            : s.action === 'tune'
                              ? 'text-[#F0B90B] bg-[#F0B90B]/10 border-[#F0B90B]/30'
                              : 'text-slate-300 bg-[#162238] border-[#283B5E]';
                      return (
                        <tr key={s.strategyKey} className="hover:bg-[#10192D]">
                          <td className="py-2.5 font-mono tabular-nums text-slate-400">{s.rank}</td>
                          <td className="py-2.5">
                            <div className="font-bold text-white">{s.labelAr}</div>
                            <div className="text-[10px] text-slate-400 font-mono">{s.strategyKey}</div>
                          </td>
                          <td className="py-2.5">
                            <span className={`inline-block px-2 py-0.5 rounded border text-[11px] font-bold whitespace-nowrap ${actionTone}`}>
                              {s.actionLabelAr}
                            </span>
                          </td>
                          <td className="py-2.5 text-end font-mono tabular-nums text-slate-200">
                            {s.metrics.count}
                            {!s.metrics.sufficientSample && (
                              <div className="text-[10px] text-[#F0B90B]">
                                {isAr ? 'غير كافٍ للحكم' : 'Low N'}
                              </div>
                            )}
                          </td>
                          <td className="py-2.5 text-end font-mono tabular-nums">
                            {s.metrics.sufficientSample ? (
                              <>
                                <div className="font-bold text-white">{s.metrics.winRatePct}%</div>
                                <div className="text-[10px] text-[#38BDF8]">
                                  [{s.metrics.ciLow95Pct}–{s.metrics.ciHigh95Pct}%]
                                </div>
                              </>
                            ) : (
                              <span className="text-[#F0B90B] font-sans">
                                {isAr ? 'غير كافٍ للحكم' : 'Insufficient'}
                              </span>
                            )}
                          </td>
                          <td className="py-2.5 text-end font-mono tabular-nums text-slate-200">
                            {s.metrics.sufficientSample
                              ? s.metrics.profitFactor?.toFixed(2) ?? '—'
                              : '—'}
                          </td>
                          <td
                            className={`py-2.5 text-end font-mono tabular-nums font-bold ${
                              !s.metrics.sufficientSample
                                ? 'text-slate-400'
                                : (s.metrics.expectancyPct ?? 0) >= 0
                                  ? 'text-[#10B981]'
                                  : 'text-[#EF4444]'
                            }`}
                          >
                            {s.metrics.sufficientSample && s.metrics.expectancyPct !== null
                              ? `${s.metrics.expectancyPct >= 0 ? '+' : ''}${s.metrics.expectancyPct.toFixed(3)}%`
                              : '—'}
                          </td>
                          <td className="py-2.5 text-end font-mono tabular-nums text-[#EF4444]">
                            {s.metrics.maxDrawdownPct !== null ? `-${s.metrics.maxDrawdownPct}%` : '—'}
                          </td>
                          <td className="py-2.5 text-end font-mono tabular-nums text-slate-200">
                            {s.metrics.targetHitRatePct !== null ? `${s.metrics.targetHitRatePct}%` : '—'}
                          </td>
                          <td className="py-2.5 text-end font-mono tabular-nums text-slate-300">
                            {formatDurationShort(s.metrics.avgDurationMs)}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          {/* Breakdown by Timeframe & BTC Regime */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <section className="bg-[#0B1220] border border-[#1B2942] rounded-xl p-4 space-y-3">
              <h3 className="text-xs font-bold text-white">
                {isAr ? 'الأداء حسب الإطار الزمني' : 'Breakdown by Timeframe'}
              </h3>
              <div className="space-y-2 text-xs">
                {summary.byTimeframe.map((tf) => (
                  <div
                    key={tf.key}
                    className="flex items-center justify-between py-1.5 px-2.5 rounded-lg bg-[#060A13] border border-[#152036]"
                  >
                    <span className="font-mono font-bold text-white">{tf.labelAr}</span>
                    <div className="flex items-center gap-4 font-mono tabular-nums">
                      <span className="text-slate-400">{tf.count}</span>
                      <span className="text-slate-200">
                        {tf.sufficientSample ? `${tf.winRatePct}%` : isAr ? 'غير كافٍ' : 'Low N'}
                      </span>
                      <span className={tf.netPnlPct >= 0 ? 'text-[#10B981] font-bold' : 'text-[#EF4444] font-bold'}>
                        {tf.netPnlPct >= 0 ? '+' : ''}
                        {tf.netPnlPct}%
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            </section>

            <section className="bg-[#0B1220] border border-[#1B2942] rounded-xl p-4 space-y-3">
              <h3 className="text-xs font-bold text-white">
                {isAr ? 'الأداء حسب حالة البيتكوين BTC' : 'Breakdown by BTC Regime'}
              </h3>
              <div className="space-y-2 text-xs">
                {summary.byBtcRegime.map((reg) => (
                  <div
                    key={reg.key}
                    className="flex items-center justify-between py-1.5 px-2.5 rounded-lg bg-[#060A13] border border-[#152036]"
                  >
                    <span className="font-bold text-white">{reg.labelAr}</span>
                    <div className="flex items-center gap-4 font-mono tabular-nums">
                      <span className="text-slate-400">{reg.count}</span>
                      <span className="text-slate-200">
                        {reg.sufficientSample ? `${reg.winRatePct}%` : isAr ? 'غير كافٍ' : 'Low N'}
                      </span>
                      <span className={reg.netPnlPct >= 0 ? 'text-[#10B981] font-bold' : 'text-[#EF4444] font-bold'}>
                        {reg.netPnlPct >= 0 ? '+' : ''}
                        {reg.netPnlPct}%
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            </section>
          </div>
        </div>
      )}

      {/* TAB 3: WINNERS & LOSERS + FULL PAGINATED RECORDS */}
      {activeTab === 'winners_losers' && summary && (
        <div className="space-y-5">
          {/* Best & Worst Trades */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <section className="bg-[#0B1220] border border-[#1B2942] rounded-xl p-4 space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-bold text-[#10B981] flex items-center gap-1.5">
                  <TrendingUp className="w-4 h-4" />
                  <span>{isAr ? 'أفضل الصفقات الرابحة' : 'Top Winning Trades'}</span>
                </h3>
                <span className="text-[11px] font-mono text-slate-400">{summary.bestTrades.length}</span>
              </div>
              <div className="space-y-1.5 max-h-80 overflow-y-auto text-xs">
                {summary.bestTrades.map((r) => (
                  <div
                    key={r.id}
                    className="flex items-center justify-between gap-2 py-2 px-3 rounded-lg bg-[#060A13] border border-[#152036]"
                  >
                    <div className="min-w-0">
                      <div className="font-mono font-bold text-white">
                        {r.symbol} · {r.timeframe}
                      </div>
                      <div className="text-[11px] text-slate-400 truncate">
                        {r.strategyLabelAr} · {SOURCE_LABELS_AR[r.source]} · {formatDurationShort(r.durationMs)}
                      </div>
                    </div>
                    <div className="text-end font-mono tabular-nums shrink-0">
                      <div className="font-bold text-[#10B981]">+{r.netPnlPct.toFixed(2)}%</div>
                      <div className="text-[10px] text-slate-400">
                        {r.entryContext.score !== null ? `Score ${r.entryContext.score}` : '—'}
                      </div>
                    </div>
                  </div>
                ))}
                {summary.bestTrades.length === 0 && (
                  <div className="text-slate-500 text-center py-6">{isAr ? 'لا توجد صفقات رابحة بعد.' : 'No winners yet.'}</div>
                )}
              </div>
            </section>

            <section className="bg-[#0B1220] border border-[#1B2942] rounded-xl p-4 space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-bold text-[#EF4444] flex items-center gap-1.5">
                  <TrendingDown className="w-4 h-4" />
                  <span>{isAr ? 'أكبر الصفقات الخاسرة وتصنيفها' : 'Worst Losing Trades & Cause'}</span>
                </h3>
                <span className="text-[11px] font-mono text-slate-400">{summary.worstTrades.length}</span>
              </div>
              <div className="space-y-1.5 max-h-80 overflow-y-auto text-xs">
                {summary.worstTrades.map((r) => {
                  const cause = classifyLossCause(r);
                  return (
                    <div
                      key={r.id}
                      className="flex items-center justify-between gap-2 py-2 px-3 rounded-lg bg-[#060A13] border border-[#152036]"
                    >
                      <div className="min-w-0">
                        <div className="font-mono font-bold text-white">
                          {r.symbol} · {r.timeframe}
                        </div>
                        <div className="text-[11px] text-amber-300 truncate">
                          {LOSS_CAUSE_AR[cause] || cause} · {r.strategyLabelAr}
                        </div>
                      </div>
                      <div className="text-end font-mono tabular-nums shrink-0">
                        <div className="font-bold text-[#EF4444]">{r.netPnlPct.toFixed(2)}%</div>
                        <div className="text-[10px] text-slate-400">
                          {r.entryContext.btcRegime} · {formatDurationShort(r.durationMs)}
                        </div>
                      </div>
                    </div>
                  );
                })}
                {summary.worstTrades.length === 0 && (
                  <div className="text-slate-500 text-center py-6">{isAr ? 'لا توجد صفقات خاسرة مسجلة.' : 'No losses logged.'}</div>
                )}
              </div>
            </section>
          </div>

          {/* By Coin Ranking */}
          <section className="bg-[#0B1220] border border-[#1B2942] rounded-xl p-4 space-y-3">
            <h3 className="text-sm font-bold text-white">
              {isAr ? 'العملات الأكثر والأقل مساهمة في الأداء' : 'Performance by Symbol'}
            </h3>
            <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-6 gap-2.5 text-xs">
              {summary.bySymbol.slice(0, 12).map((sym) => (
                <div
                  key={sym.key}
                  className="bg-[#060A13] border border-[#152036] rounded-lg p-2.5 space-y-1"
                >
                  <div className="flex items-center justify-between">
                    <span className="font-mono font-bold text-white">{sym.key}</span>
                    <span className="font-mono text-[10px] text-slate-400">{sym.count}</span>
                  </div>
                  <div
                    className={`font-mono tabular-nums font-bold ${
                      sym.netPnlPct >= 0 ? 'text-[#10B981]' : 'text-[#EF4444]'
                    }`}
                  >
                    {sym.netPnlPct >= 0 ? '+' : ''}
                    {sym.netPnlPct.toFixed(2)}%
                  </div>
                </div>
              ))}
            </div>
          </section>

          {/* Paginated Unified Records Table */}
          <section className="bg-[#0B1220] border border-[#1B2942] rounded-xl p-4 sm:p-5 space-y-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-bold text-white">
                {isAr ? `السجل الموحد للصفقات والنتائج (${recordsTotal})` : `Unified Training Records (${recordsTotal})`}
              </h3>
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <input
                  type="text"
                  value={recordSymbolFilter}
                  onChange={(e) => setRecordSymbolFilter(e.target.value)}
                  placeholder={isAr ? 'بحث بالرمز...' : 'Symbol...'}
                  className="bg-[#060A13] border border-[#1B2942] rounded-lg px-2.5 py-1.5 text-white font-mono uppercase w-28"
                />
                <select
                  value={recordOutcomeFilter}
                  onChange={(e) => setRecordOutcomeFilter(e.target.value as 'all' | 'win' | 'loss')}
                  className="bg-[#060A13] border border-[#1B2942] rounded-lg px-2.5 py-1.5 text-slate-200"
                >
                  <option value="all">{isAr ? 'الكل (ربح/خسارة)' : 'All Outcomes'}</option>
                  <option value="win">{isAr ? 'الرابحة فقط' : 'Winners Only'}</option>
                  <option value="loss">{isAr ? 'الخاسرة فقط' : 'Losers Only'}</option>
                </select>
                <button
                  type="button"
                  onClick={() => exportRecords('csv')}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#060A13] border border-[#1B2942] text-slate-200 hover:border-[#F0B90B]/50"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>CSV</span>
                </button>
                <button
                  type="button"
                  onClick={() => exportRecords('json')}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#060A13] border border-[#1B2942] text-slate-200 hover:border-[#F0B90B]/50"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>JSON</span>
                </button>
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead>
                  <tr className="text-slate-400 border-b border-[#1B2942]">
                    <th className="py-2 text-start">{isAr ? 'العملة' : 'Symbol'}</th>
                    <th className="py-2 text-start">{isAr ? 'المصدر / البيئة' : 'Source / Env'}</th>
                    <th className="py-2 text-start">{isAr ? 'الاستراتيجية' : 'Strategy'}</th>
                    <th className="py-2 text-end">{isAr ? 'الدخول' : 'Entry'}</th>
                    <th className="py-2 text-end">{isAr ? 'الخروج' : 'Exit'}</th>
                    <th className="py-2 text-end">{isAr ? 'الصافي %' : 'Net %'}</th>
                    <th className="py-2 text-end">{isAr ? 'الدرجة' : 'Score'}</th>
                    <th className="py-2 text-end">{isAr ? 'السبب / المدة' : 'Reason / Hold'}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#152036]">
                  {records.map((r) => (
                    <tr key={r.id} className="hover:bg-[#10192D]">
                      <td className="py-2 font-mono font-bold text-white">
                        {r.symbol} <span className="text-slate-400 font-normal">{r.timeframe}</span>
                      </td>
                      <td className="py-2 text-slate-300">
                        <div>{SOURCE_LABELS_AR[r.source]}</div>
                        <div className="text-[10px] font-mono text-slate-500">{r.environment}</div>
                      </td>
                      <td className="py-2 text-slate-200">{r.strategyLabelAr}</td>
                      <td className="py-2 text-end font-mono tabular-nums text-slate-300">${formatPrice(r.entryPrice)}</td>
                      <td className="py-2 text-end font-mono tabular-nums text-slate-300">${formatPrice(r.exitPrice)}</td>
                      <td
                        className={`py-2 text-end font-mono tabular-nums font-bold ${
                          r.netPnlPct > 0 ? 'text-[#10B981]' : 'text-[#EF4444]'
                        }`}
                      >
                        {r.netPnlPct > 0 ? '+' : ''}
                        {r.netPnlPct.toFixed(2)}%
                      </td>
                      <td className="py-2 text-end font-mono tabular-nums text-[#F0B90B]">
                        {r.entryContext.score ?? '—'}
                      </td>
                      <td className="py-2 text-end text-slate-300">
                        <div>{r.exitReason}</div>
                        <div className="text-[10px] font-mono text-slate-500">{formatDurationShort(r.durationMs)}</div>
                      </td>
                    </tr>
                  ))}
                  {records.length === 0 && (
                    <tr>
                      <td colSpan={8} className="py-8 text-center text-slate-500">
                        {isAr ? 'لا توجد سجلات مطابقة.' : 'No matching records.'}
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>

            {recordsTotalPages > 1 && (
              <div className="flex items-center justify-between pt-2 text-xs">
                <button
                  type="button"
                  disabled={recordsPage <= 1}
                  onClick={() => void fetchRecordsPage(recordsPage - 1)}
                  className="px-3 py-1.5 rounded-lg bg-[#060A13] border border-[#1B2942] text-slate-200 disabled:opacity-40"
                >
                  {isAr ? 'السابق' : 'Previous'}
                </button>
                <span className="font-mono tabular-nums text-slate-400">
                  {recordsPage} / {recordsTotalPages}
                </span>
                <button
                  type="button"
                  disabled={recordsPage >= recordsTotalPages}
                  onClick={() => void fetchRecordsPage(recordsPage + 1)}
                  className="px-3 py-1.5 rounded-lg bg-[#060A13] border border-[#1B2942] text-slate-200 disabled:opacity-40"
                >
                  {isAr ? 'التالي' : 'Next'}
                </button>
              </div>
            )}
          </section>
        </div>
      )}

      {/* TAB 4: DIAGNOSTICS */}
      {activeTab === 'diagnostics' && summary && (
        <div className="space-y-5">
          {/* Degradation Alerts */}
          <section className="bg-[#0B1220] border border-[#1B2942] rounded-xl p-4 sm:p-5 space-y-3">
            <h2 className="text-sm font-bold text-white flex items-center gap-2">
              <Activity className="w-4 h-4 text-[#F0B90B]" />
              <span>{isAr ? 'كشف تدهور الأداء (آخر 7 أيام مقابل ما قبلها)' : 'Degradation Alerts (7d vs Prior)'}</span>
            </h2>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
              {summary.degradationAlerts.map((d) => {
                const borderCol =
                  d.severity === 'critical'
                    ? 'border-[#EF4444]/50 bg-[#EF4444]/10'
                    : d.severity === 'watch'
                      ? 'border-[#F0B90B]/40 bg-[#F0B90B]/10'
                      : 'border-[#152036] bg-[#060A13]';
                return (
                  <div key={d.strategyKey} className={`rounded-lg border p-3 space-y-1 ${borderCol}`}>
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-bold text-white">{d.labelAr}</span>
                      <span className="font-mono text-[11px] text-slate-400">
                        7d: {d.recentCount} | {isAr ? 'سابقاً:' : 'Prior:'} {d.baselineCount}
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-300">{d.messageAr}</p>
                  </div>
                );
              })}
              {summary.degradationAlerts.length === 0 && (
                <div className="text-xs text-slate-500">{isAr ? 'لا توجد تنبيهات تدهور.' : 'No degradation alerts.'}</div>
              )}
            </div>
          </section>

          {/* Loss Causes + Correlated Conditions */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <section className="bg-[#0B1220] border border-[#1B2942] rounded-xl p-4 sm:p-5 space-y-3">
              <h3 className="text-sm font-bold text-white">
                {isAr ? `تشخيص أسباب الخسائر (${summary.lossDiagnosis.totalLosses})` : 'Loss Cause Classification'}
              </h3>
              <div className="space-y-2.5 text-xs">
                {summary.lossDiagnosis.causes.map((c) => (
                  <div key={c.cause} className="space-y-1">
                    <div className="flex items-center justify-between">
                      <span className="font-semibold text-white">{c.labelAr}</span>
                      <span className="font-mono tabular-nums text-slate-300">
                        {c.count} ({c.sharePct}%) · {c.avgLossPct}%
                      </span>
                    </div>
                    <div className="h-2 bg-[#060A13] rounded-full overflow-hidden">
                      <div
                        className="h-full bg-[#EF4444]"
                        style={{ width: `${Math.min(100, c.sharePct)}%` }}
                      />
                    </div>
                  </div>
                ))}
                {summary.lossDiagnosis.causes.length === 0 && (
                  <div className="text-slate-500">{isAr ? 'لا توجد خسائر مصنفة بعد.' : 'No losses recorded.'}</div>
                )}
              </div>
            </section>

            <section className="bg-[#0B1220] border border-[#1B2942] rounded-xl p-4 sm:p-5 space-y-3">
              <h3 className="text-sm font-bold text-white">
                {isAr ? 'الشروط الأكثر ارتباطاً بالخسارة' : 'Conditions Most Correlated with Losses'}
              </h3>
              <div className="space-y-2 text-xs">
                {summary.lossDiagnosis.topCorrelatedConditions.map((cond) => (
                  <div
                    key={cond.conditionKey}
                    className="flex items-center justify-between gap-2 p-2.5 rounded-lg bg-[#060A13] border border-[#152036]"
                  >
                    <div className="min-w-0">
                      <div className="font-semibold text-white truncate">{cond.labelAr}</div>
                      <div className="text-[11px] font-mono text-slate-400">
                        {cond.matchingLosses}/{cond.matchingTotal} ({cond.lossRateWhenPresentPct}% {isAr ? 'خسارة' : 'loss'})
                      </div>
                    </div>
                    <span
                      className={`font-mono tabular-nums font-bold shrink-0 ${
                        cond.liftPct > 0 ? 'text-[#EF4444]' : 'text-[#10B981]'
                      }`}
                    >
                      {cond.liftPct > 0 ? '+' : ''}
                      {cond.liftPct}%
                    </span>
                  </div>
                ))}
                {summary.lossDiagnosis.topCorrelatedConditions.length === 0 && (
                  <div className="text-slate-500">
                    {isAr ? 'تحتاج الشروط 3 حالات على الأقل لحساب الارتباط.' : 'Need >=3 matching samples per condition.'}
                  </div>
                )}
              </div>
            </section>
          </div>

          {/* Winner vs Loser Feature Comparison */}
          <section className="bg-[#0B1220] border border-[#1B2942] rounded-xl p-4 sm:p-5 space-y-3">
            <h3 className="text-sm font-bold text-white">
              {isAr ? 'مقارنة الصفقات الرابحة بالخاسرة (الفروقات الإحصائية)' : 'Winners vs Losers Statistical Features'}
            </h3>
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead>
                  <tr className="text-slate-400 border-b border-[#1B2942]">
                    <th className="py-2 text-start">{isAr ? 'الميزة' : 'Feature'}</th>
                    <th className="py-2 text-end">{isAr ? 'متوسط الرابحة' : 'Win Mean'}</th>
                    <th className="py-2 text-end">{isAr ? 'متوسط الخاسرة' : 'Loss Mean'}</th>
                    <th className="py-2 text-end">{isAr ? 'وسيط الرابحة / الخاسرة' : 'Medians'}</th>
                    <th className="py-2 text-end">{isAr ? 'الفرق' : 'Diff'}</th>
                    <th className="py-2 text-start ps-3">{isAr ? 'الدلالة' : 'Insight'}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#152036]">
                  {summary.featureComparison.map((f) => (
                    <tr key={f.featureKey} className="hover:bg-[#10192D]">
                      <td className="py-2 font-semibold text-white">{f.labelAr}</td>
                      <td className="py-2 text-end font-mono tabular-nums text-[#10B981]">
                        {f.winnersMean ?? '—'}
                      </td>
                      <td className="py-2 text-end font-mono tabular-nums text-[#EF4444]">
                        {f.losersMean ?? '—'}
                      </td>
                      <td className="py-2 text-end font-mono tabular-nums text-slate-300">
                        {f.winnersMedian ?? '—'} / {f.losersMedian ?? '—'}
                      </td>
                      <td className="py-2 text-end font-mono tabular-nums text-[#F0B90B]">
                        {f.diffMean !== null ? `${f.diffMean > 0 ? '+' : ''}${f.diffMean}` : '—'}
                      </td>
                      <td className="py-2 ps-3 text-slate-300">{f.insightAr}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          {/* PnL Distribution Histogram & Exit Reason Breakdown */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <section className="bg-[#0B1220] border border-[#1B2942] rounded-xl p-4 sm:p-5 space-y-3">
              <h3 className="text-sm font-bold text-white flex items-center gap-2">
                <BarChart3 className="w-4 h-4 text-[#38BDF8]" />
                <span>{isAr ? 'توزيع العائد الصافي (PnL Histogram)' : 'Net Return Distribution'}</span>
              </h3>
              <div className="grid grid-cols-8 gap-2 items-end h-36 pt-4">
                {summary.pnlHistogram.map((b) => {
                  const maxC = Math.max(1, ...summary.pnlHistogram.map((x) => x.count));
                  const pctH = Math.round((b.count / maxC) * 100);
                  return (
                    <div key={b.rangeLabel} className="flex flex-col items-center gap-1 h-full justify-end">
                      <span className="font-mono text-[10px] text-slate-300">{b.count}</span>
                      <div
                        className={`w-full rounded-t ${b.isPositive ? 'bg-[#10B981]' : 'bg-[#EF4444]'}`}
                        style={{ height: `${Math.max(4, pctH)}%` }}
                      />
                      <span className="font-mono text-[9px] text-slate-400 text-center leading-tight">
                        {b.rangeLabel}
                      </span>
                    </div>
                  );
                })}
              </div>
            </section>

            <section className="bg-[#0B1220] border border-[#1B2942] rounded-xl p-4 sm:p-5 space-y-3">
              <h3 className="text-sm font-bold text-white flex items-center gap-2">
                <Layers className="w-4 h-4 text-[#F0B90B]" />
                <span>{isAr ? 'توزيع الصفقات حسب سبب الخروج' : 'Breakdown by Exit Reason'}</span>
              </h3>
              <div className="space-y-2 text-xs">
                {summary.byExitReason.map((er) => (
                  <div
                    key={er.key}
                    className="flex items-center justify-between py-2 px-3 rounded-lg bg-[#060A13] border border-[#152036]"
                  >
                    <span className="font-semibold text-white">{er.labelAr}</span>
                    <div className="flex items-center gap-4 font-mono tabular-nums">
                      <span className="text-slate-400">{er.count}</span>
                      <span className={er.netPnlPct >= 0 ? 'text-[#10B981] font-bold' : 'text-[#EF4444] font-bold'}>
                        {er.netPnlPct >= 0 ? '+' : ''}
                        {er.netPnlPct.toFixed(2)}%
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            </section>
          </div>

          {/* Hour x Weekday Heatmap */}
          <section className="bg-[#0B1220] border border-[#1B2942] rounded-xl p-4 sm:p-5 space-y-3">
            <h3 className="text-sm font-bold text-white">
              {isAr ? 'خريطة الأداء الحرارية (اليوم × الساعة UTC)' : 'Day of Week × Hour UTC Heatmap'}
            </h3>
            <div className="overflow-x-auto">
              <div className="min-w-[680px] space-y-1 text-[10px] font-mono">
                <div className="grid grid-cols-[64px_repeat(24,minmax(0,1fr))] gap-1 text-slate-500 pb-1">
                  <div />
                  {Array.from({ length: 24 }, (_, h) => (
                    <div key={h} className="text-center">
                      {String(h).padStart(2, '0')}
                    </div>
                  ))}
                </div>
                {WEEKDAYS_AR.map((dayName, dIdx) => (
                  <div key={dayName} className="grid grid-cols-[64px_repeat(24,minmax(0,1fr))] gap-1 items-center">
                    <div className="font-sans text-[11px] text-slate-300 truncate">{dayName}</div>
                    {Array.from({ length: 24 }, (_, hIdx) => {
                      const cell = summary.heatmap.find(
                        (c) => c.dayOfWeek === dIdx && c.hourUtc === hIdx
                      );
                      const bg =
                        !cell || cell.count === 0
                          ? 'bg-[#060A13] border-[#152036]'
                          : (cell.avgPnlPct ?? 0) > 0.3
                            ? 'bg-[#10B981]/50 border-[#10B981]/70 text-white'
                            : (cell.avgPnlPct ?? 0) >= 0
                              ? 'bg-[#10B981]/20 border-[#10B981]/40 text-emerald-200'
                              : (cell.avgPnlPct ?? 0) > -0.5
                                ? 'bg-[#EF4444]/20 border-[#EF4444]/40 text-rose-200'
                                : 'bg-[#EF4444]/55 border-[#EF4444]/75 text-white';
                      return (
                        <div
                          key={hIdx}
                          title={
                            cell && cell.count > 0
                              ? `${dayName} ${String(hIdx).padStart(2, '0')}:00 UTC | ${cell.count} trades | Avg ${cell.avgPnlPct}% | Win ${cell.winRatePct}%`
                              : `${dayName} ${String(hIdx).padStart(2, '0')}:00 UTC | 0 trades`
                          }
                          className={`h-6 rounded border flex items-center justify-center ${bg}`}
                        >
                          {cell && cell.count > 0 ? cell.count : ''}
                        </div>
                      );
                    })}
                  </div>
                ))}
              </div>
            </div>
          </section>
        </div>
      )}

      {/* TAB 5: RECOMMENDATIONS & SIMULATOR & APPLIED TRACKING */}
      {activeTab === 'recommendations' && (
        <div className="space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-bold text-white">
                {isAr
                  ? 'التوصيات التحليلية القابلة للاختبار والتطبيق اليدوي'
                  : 'Actionable Recommendations (Manual Review & Simulation Only)'}
              </h2>
              <p className="text-[11px] text-slate-400">
                {isAr
                  ? 'كل توصية مبنية على تقسيم تدريب/اختبار (Train/Test OOS) ولا تُفعَّل أبداً بدون تأكيدك الصريح.'
                  : 'Generated via chronological Train/Test OOS validation; never auto-applied.'}
              </p>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => exportRecommendations('csv')}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#0B1220] border border-[#1B2942] text-xs text-slate-200 hover:border-[#F0B90B]/50"
              >
                <Download className="w-3.5 h-3.5" />
                <span>CSV</span>
              </button>
              <button
                type="button"
                onClick={() => exportRecommendations('json')}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#0B1220] border border-[#1B2942] text-xs text-slate-200 hover:border-[#F0B90B]/50"
              >
                <Download className="w-3.5 h-3.5" />
                <span>JSON</span>
              </button>
            </div>
          </div>

          <div className="space-y-3.5">
            {recommendations.map((rec) => {
              const simRes = simulationByRecId[rec.id];
              const simErr = simulationErrorByRecId[rec.id];
              const isSimulating = simulatingRecId === rec.id;
              const isCollectOnly = rec.type === 'collect_more_data';
              const hasSettingsPatch = Boolean(
                rec.suggestedPaperPatch || rec.suggestedScannerPatch
              );

              return (
                <article
                  key={rec.id}
                  className="bg-[#0B1220] border border-[#1B2942] rounded-xl p-4 sm:p-5 space-y-3.5"
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2 text-[11px]">
                        <span
                          className={`px-2 py-0.5 rounded border font-bold ${
                            rec.priority === 'high'
                              ? 'bg-[#10B981]/15 border-[#10B981]/40 text-[#10B981]'
                              : rec.priority === 'medium'
                                ? 'bg-[#F0B90B]/15 border-[#F0B90B]/40 text-[#F0B90B]'
                                : 'bg-[#162238] border-[#283B5E] text-slate-300'
                          }`}
                        >
                          {rec.strategyLabelAr}
                        </span>
                        <span className="font-mono text-slate-400">
                          {rec.environment} · {rec.sampleSize} {isAr ? 'صفقة' : 'trades'}
                        </span>
                      </div>
                      <h3 className="text-sm font-bold text-white">{rec.titleAr}</h3>
                    </div>

                    <div className="text-end shrink-0">
                      <div className="text-xs font-mono font-bold text-[#38BDF8]">
                        {isAr ? 'درجة الثقة:' : 'Confidence:'} {rec.confidencePct}%
                      </div>
                      <div className="text-[11px] text-slate-400">{rec.confidenceLabelAr}</div>
                    </div>
                  </div>

                  <p className="text-xs text-slate-300 leading-relaxed">{rec.evidenceAr}</p>

                  {/* Current vs Proposed Parameter + OOS Before/After */}
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
                    <div className="rounded-lg bg-[#060A13] border border-[#152036] p-3 space-y-1">
                      <div className="text-slate-400 text-[11px]">
                        {isAr ? 'المعامل الحالي ← المقترح' : 'Current → Proposed'}
                      </div>
                      <div className="font-mono text-slate-300">{rec.currentParamLabel}</div>
                      <div className="font-mono font-bold text-[#F0B90B]">
                        → {rec.proposedParamLabel}
                      </div>
                    </div>

                    <div className="rounded-lg bg-[#060A13] border border-[#152036] p-3 space-y-1 font-mono tabular-nums">
                      <div className="text-slate-400 font-sans text-[11px]">
                        {isAr ? 'الأداء على بيانات الاختبار الخارجية (OOS)' : 'Out-of-Sample Before / After'}
                      </div>
                      {rec.beforeOos && rec.afterOos ? (
                        <div className="grid grid-cols-2 gap-2">
                          <div>
                            <div className="text-[10px] text-slate-500">{isAr ? 'قبل' : 'Before'}</div>
                            <div className="text-slate-300">
                              {rec.beforeOos.winRatePct}% · Exp {rec.beforeOos.expectancyPct}%
                            </div>
                          </div>
                          <div>
                            <div className="text-[10px] text-[#10B981]">{isAr ? 'بعد' : 'After'}</div>
                            <div className="text-[#10B981] font-bold">
                              {rec.afterOos.winRatePct}% · Exp {rec.afterOos.expectancyPct}%
                            </div>
                          </div>
                        </div>
                      ) : (
                        <div className="font-sans text-slate-500">
                          {isAr ? 'غير كافٍ للحكم (< 30 صفقة)' : 'Insufficient (< 30)'}
                        </div>
                      )}
                    </div>
                  </div>

                  {rec.overfittingWarningAr && (
                    <div className="p-2.5 rounded-lg bg-[#F0B90B]/10 border border-[#F0B90B]/30 text-[11px] text-amber-200 flex items-center gap-2">
                      <AlertTriangle className="w-3.5 h-3.5 text-[#F0B90B] shrink-0" />
                      <span>{rec.overfittingWarningAr}</span>
                    </div>
                  )}

                  {/* Actions Row */}
                  {!isCollectOnly && (
                    <div className="flex flex-wrap items-center gap-2 pt-1">
                      <button
                        type="button"
                        disabled={isSimulating}
                        onClick={() => void handleSimulateRecommendation(rec)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#162238] hover:bg-[#1E2E4A] border border-[#283B5E] text-xs font-bold text-[#38BDF8] whitespace-nowrap shrink-0"
                      >
                        <FlaskConical className="w-3.5 h-3.5" />
                        <span>
                          {isSimulating
                            ? isAr
                              ? 'جارٍ الاختبار...'
                              : 'Simulating...'
                            : isAr
                              ? 'اختبر الاقتراح (Backtest)'
                              : 'Test Proposal (Backtest)'}
                        </span>
                      </button>

                      <button
                        type="button"
                        onClick={() => void handleCopyPreset(rec)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#060A13] hover:bg-[#131E34] border border-[#1B2942] text-xs font-semibold text-slate-200 whitespace-nowrap shrink-0"
                      >
                        {copiedRecId === rec.id ? (
                          <Check className="w-3.5 h-3.5 text-[#10B981]" />
                        ) : (
                          <Copy className="w-3.5 h-3.5" />
                        )}
                        <span>
                          {copiedRecId === rec.id
                            ? isAr
                              ? 'تم النسخ'
                              : 'Copied'
                            : isAr
                              ? 'نسخ الإعداد المقترح'
                              : 'Copy Preset'}
                        </span>
                      </button>

                      {hasSettingsPatch && (
                        <button
                          type="button"
                          onClick={() =>
                            onOpenSettingsWithPrefill({
                              sourceRecommendationId: rec.id,
                              titleAr: rec.titleAr,
                              targetArea: rec.targetArea,
                              paperPatch: rec.suggestedPaperPatch,
                              scannerPatch: rec.suggestedScannerPatch,
                              reasonAr: rec.evidenceAr,
                              createdAt: Date.now(),
                            })
                          }
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#F0B90B] hover:bg-[#e5ae06] text-[#060A13] text-xs font-bold whitespace-nowrap shrink-0"
                        >
                          <SlidersHorizontal className="w-3.5 h-3.5" />
                          <span>
                            {isAr
                              ? 'تعبئة في الإعدادات (يتطلب تأكيدك)'
                              : 'Open Settings Pre-filled'}
                          </span>
                        </button>
                      )}

                      <button
                        type="button"
                        disabled={loggingRecId === rec.id}
                        onClick={() => void handleMarkAppliedManually(rec)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#060A13] border border-[#10B981]/40 text-xs font-semibold text-[#10B981] hover:bg-[#10B981]/10 whitespace-nowrap shrink-0"
                      >
                        <Check className="w-3.5 h-3.5" />
                        <span>
                          {isAr ? 'تسجيل التطبيق اليدوي للمتابعة' : 'Log Manual Apply'}
                        </span>
                      </button>
                    </div>
                  )}

                  {simErr && (
                    <div className="text-xs text-[#EF4444]">{simErr}</div>
                  )}

                  {simRes && (
                    <div className="rounded-lg bg-[#060A13] border border-[#38BDF8]/40 p-3.5 space-y-2 text-xs">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-bold text-[#38BDF8]">
                          {isAr
                            ? `نتيجة المحاكاة التاريخية (${simRes.symbol} · ${simRes.timeframe} · ${simRes.lookbackBars} شمعة)`
                            : `Backtest Comparison (${simRes.symbol} · ${simRes.timeframe})`}
                        </span>
                        <span className="text-[11px] text-slate-400">
                          {isAr ? 'اختبار قراءة فقط — لم يُطبّق شيء' : 'Simulation only — nothing applied'}
                        </span>
                      </div>
                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 font-mono tabular-nums">
                        <div>
                          <div className="text-[10px] text-slate-500">{isAr ? 'نسبة النجاح' : 'Win Rate'}</div>
                          <div className="text-white">
                            {simRes.baseline.winRateAfterFeesPct}% →{' '}
                            <strong className={simRes.delta.winRatePct >= 0 ? 'text-[#10B981]' : 'text-[#EF4444]'}>
                              {simRes.proposed.winRateAfterFeesPct}%
                            </strong>
                          </div>
                        </div>
                        <div>
                          <div className="text-[10px] text-slate-500">{isAr ? 'التوقع الصافي' : 'Expectancy'}</div>
                          <div className="text-white">
                            {simRes.baseline.expectancyPct}% →{' '}
                            <strong className={simRes.delta.expectancyPct >= 0 ? 'text-[#10B981]' : 'text-[#EF4444]'}>
                              {simRes.proposed.expectancyPct}%
                            </strong>
                          </div>
                        </div>
                        <div>
                          <div className="text-[10px] text-slate-500">Profit Factor</div>
                          <div className="text-white">
                            {simRes.baseline.profitFactor} →{' '}
                            <strong className={simRes.delta.profitFactor >= 0 ? 'text-[#10B981]' : 'text-[#EF4444]'}>
                              {simRes.proposed.profitFactor}
                            </strong>
                          </div>
                        </div>
                        <div>
                          <div className="text-[10px] text-slate-500">{isAr ? 'اختبار خارجي OOS' : 'OOS Win%'}</div>
                          <div className="text-white">
                            {simRes.baseline.outOfSample?.winRatePct ?? 0}% →{' '}
                            <strong className={simRes.delta.oosWinRatePct >= 0 ? 'text-[#10B981]' : 'text-[#EF4444]'}>
                              {simRes.proposed.outOfSample?.winRatePct ?? 0}%
                            </strong>
                          </div>
                        </div>
                      </div>
                    </div>
                  )}

                  <div className="text-[10px] text-slate-500 border-t border-[#152036] pt-2">
                    {rec.disclaimerAr}
                  </div>
                </article>
              );
            })}
          </div>

          {/* Applied Recommendations Tracking Log */}
          <section className="bg-[#0B1220] border border-[#1B2942] rounded-xl p-4 sm:p-5 space-y-3">
            <h3 className="text-sm font-bold text-white">
              {isAr
                ? 'سجل التعديلات المطبّقة يدوياً وأثرها اللاحق'
                : 'Manually Applied Changes & Post-Apply Impact'}
            </h3>
            {appliedImpacts.length === 0 ? (
              <div className="text-xs text-slate-500 py-4">
                {isAr
                  ? 'لم يتم تسجيل أي تعديل يدوي مطبّق بعد.'
                  : 'No manually applied recommendations logged yet.'}
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-xs">
                  <thead>
                    <tr className="text-slate-400 border-b border-[#1B2942]">
                      <th className="py-2 text-start">{isAr ? 'التوصية' : 'Recommendation'}</th>
                      <th className="py-2 text-start">{isAr ? 'التعديل' : 'Change'}</th>
                      <th className="py-2 text-end">{isAr ? 'التاريخ' : 'Applied At'}</th>
                      <th className="py-2 text-end">{isAr ? 'قبل' : 'Before'}</th>
                      <th className="py-2 text-end">{isAr ? 'بعد (اللاحق)' : 'After'}</th>
                      <th className="py-2 text-end">{isAr ? 'الأثر' : 'Impact'}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#152036]">
                    {appliedImpacts.map((imp) => (
                      <tr key={imp.log.id}>
                        <td className="py-2 font-semibold text-white">{imp.log.titleAr}</td>
                        <td className="py-2 font-mono text-slate-300">
                          {imp.log.previousValue} → {imp.log.appliedValue}
                        </td>
                        <td className="py-2 text-end font-mono text-slate-400">
                          {formatDateTime(imp.log.appliedAt, lang)}
                        </td>
                        <td className="py-2 text-end font-mono tabular-nums text-slate-300">
                          {imp.log.baselineSnapshot.winRatePct ?? '—'}% ({imp.log.baselineSnapshot.count})
                        </td>
                        <td className="py-2 text-end font-mono tabular-nums text-slate-200">
                          {imp.postWinRatePct !== null ? `${imp.postWinRatePct}%` : '—'} ({imp.postCount})
                        </td>
                        <td className="py-2 text-end font-bold text-[#F0B90B]">{imp.statusLabelAr}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </div>
      )}
    </div>
  );
};
