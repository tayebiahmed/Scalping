import {
  Activity,
  AlertTriangle,
  ArrowDownRight,
  ArrowUpDown,
  ArrowUpRight,
  BarChart3,
  Check,
  CheckCircle2,
  ClipboardCopy,
  Database,
  Download,
  ExternalLink,
  Filter,
  FlaskConical,
  Info,
  Layers,
  PauseCircle,
  RefreshCw,
  ShieldCheck,
  SlidersHorizontal,
  TrendingDown,
  TrendingUp,
} from 'lucide-react';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { safeFetchJson } from '../engine/binanceClient.ts';
import {
  TRAINING_ENVIRONMENT_LABELS,
  TRAINING_LOSS_CATEGORY_LABELS,
  TRAINING_SOURCE_LABELS,
} from '../engine/trainingAnalyzer.ts';
import type {
  TrainingAnalysisReport,
  TrainingEnvironment,
  TrainingParameterSuggestion,
  TrainingPerformanceMetrics,
  TrainingRecord,
  TrainingRecommendationsBundle,
  TrainingSource,
} from '../engine/trainingTypes.ts';
import type { BacktestSummary, Language, PaperPortfolioConfig } from '../engine/types.ts';
import { formatCompactUsd, formatDateTime, formatPrice } from '../utils/format.ts';

type TrainingTabId =
  | 'overview'
  | 'strategies'
  | 'trades'
  | 'diagnostics'
  | 'recommendations'
  | 'export';

interface SummaryApiResponse {
  ok: boolean;
  error?: string;
  lastSyncAt: number | null;
  syncStats?: { addedCount: number; updatedCount: number; totalRecords: number };
  totalStoredRecords: number;
  filteredRecordsCount: number;
  report: TrainingAnalysisReport;
  recommendationsSummary: {
    verdictsCount: number;
    suggestionsCount: number;
    enableCount: number;
    pauseCount: number;
    collectMoreCount: number;
  };
  disclaimerAr: string;
  disclaimerEn: string;
}

interface RecordsApiResponse {
  ok: boolean;
  error?: string;
  page: number;
  limit: number;
  total: number;
  totalPages: number;
  items: TrainingRecord[];
}

interface RecommendationsApiResponse {
  ok: boolean;
  error?: string;
  filteredRecordsCount: number;
  bundle: TrainingRecommendationsBundle;
  currentPaperConfig: Partial<PaperPortfolioConfig>;
}

interface SimulateApiResponse {
  ok: boolean;
  error?: string;
  symbol: string;
  strategy: string;
  timeframe: string;
  barsCount: number;
  before: BacktestSummary;
  after: BacktestSummary;
  delta: {
    winRatePct: number;
    expectancyPct: number;
    profitFactor: number;
    netCumulativeReturnPct: number;
    maxDrawdownPct: number;
    signalCount: number;
  };
  disclaimerAr: string;
  disclaimerEn: string;
}

interface StrategyTrainingViewProps {
  lang: Language;
  readOnly?: boolean;
  onOpenSettingsWithProposal?: (suggestion: TrainingParameterSuggestion) => void;
}

function formatDurationCompact(ms: number, isAr: boolean): string {
  if (!Number.isFinite(ms) || ms <= 0) return isAr ? '0د' : '0m';
  const totalMin = Math.round(ms / 60_000);
  if (totalMin < 60) return isAr ? `${totalMin}د` : `${totalMin}m`;
  const hours = Math.floor(totalMin / 60);
  const remMin = totalMin % 60;
  if (hours < 24) return isAr ? `${hours}س ${remMin}د` : `${hours}h ${remMin}m`;
  const days = Math.floor(hours / 24);
  const remH = hours % 24;
  return isAr ? `${days}ي ${remH}س` : `${days}d ${remH}h`;
}

function downloadBlob(content: string, filename: string, mimeType: string) {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

function escapeCsvCell(val: unknown): string {
  const raw = val === null || val === undefined ? '' : String(val);
  if (raw.includes(',') || raw.includes('"') || raw.includes('\n')) {
    return `"${raw.replace(/"/g, '""')}"`;
  }
  return raw;
}

const DAY_NAMES_AR = ['الأحد', 'الإثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'];
const DAY_NAMES_EN = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

export const StrategyTrainingView: React.FC<StrategyTrainingViewProps> = ({
  lang,
  readOnly = false,
  onOpenSettingsWithProposal,
}) => {
  const isAr = lang === 'ar';
  const [activeTab, setActiveTab] = useState<TrainingTabId>('overview');

  // Filters (Environment isolation prioritized at the top)
  const [envFilter, setEnvFilter] = useState<TrainingEnvironment | 'all'>('all');
  const [sourceFilter, setSourceFilter] = useState<TrainingSource | 'all'>('all');
  const [periodFilter, setPeriodFilter] = useState<'all' | '7d' | '30d' | '90d'>('all');
  const [strategyFilter, setStrategyFilter] = useState<string>('all');

  // Records tab controls
  const [recordSymbolQuery, setRecordSymbolQuery] = useState('');
  const [recordOutcome, setRecordOutcome] = useState<'all' | 'win' | 'loss' | 'active'>('all');
  const [recordSort, setRecordSort] = useState<
    'newest' | 'oldest' | 'pnl_desc' | 'pnl_asc' | 'duration_desc'
  >('newest');
  const [recordPage, setRecordPage] = useState(1);
  const [recordLimit, setRecordLimit] = useState(25);

  // Strategy table sort
  const [stratSortKey, setStratSortKey] = useState<
    'expectancyPct' | 'winRatePct' | 'profitFactor' | 'closedCount' | 'maxDrawdownPct'
  >('expectancyPct');
  const [stratSortAsc, setStratSortAsc] = useState(false);

  // Remote state
  const [loadingSummary, setLoadingSummary] = useState(true);
  const [loadingRecords, setLoadingRecords] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [summaryData, setSummaryData] = useState<SummaryApiResponse | null>(null);
  const [recsData, setRecsData] = useState<RecommendationsApiResponse | null>(null);
  const [recordsData, setRecordsData] = useState<RecordsApiResponse | null>(null);

  // Simulation & Manual Copy / Log states
  const [simulatingId, setSimulatingId] = useState<string | null>(null);
  const [simResults, setSimResults] = useState<Record<string, SimulateApiResponse>>({});
  const [simErrors, setSimErrors] = useState<Record<string, string>>({});
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [loggingId, setLoggingId] = useState<string | null>(null);
  const [exportingCsv, setExportingCsv] = useState(false);

  const loadSummaryAndRecs = useCallback(async () => {
    setLoadingSummary(true);
    setErrorMsg(null);
    const qs = new URLSearchParams({
      environment: envFilter,
      source: sourceFilter,
      period: periodFilter,
      strategy: strategyFilter,
    }).toString();

    try {
      const [sumRes, recRes] = await Promise.all([
        safeFetchJson<SummaryApiResponse>(`/api/training/summary?${qs}`),
        safeFetchJson<RecommendationsApiResponse>(`/api/training/recommendations?${qs}`),
      ]);

      if (!sumRes.ok || !sumRes.data?.ok) {
        setErrorMsg(
          sumRes.data?.error ||
            sumRes.error ||
            (isAr ? 'تعذّر تحميل بيانات تدريب الاستراتيجيات' : 'Failed to load training summary')
        );
      } else {
        setSummaryData(sumRes.data);
      }

      if (recRes.ok && recRes.data?.ok) {
        setRecsData(recRes.data);
      }
    } catch (err: any) {
      setErrorMsg(err?.message || 'Error loading strategy training data');
    } finally {
      setLoadingSummary(false);
    }
  }, [envFilter, sourceFilter, periodFilter, strategyFilter, isAr]);

  const loadRecords = useCallback(async () => {
    setLoadingRecords(true);
    const qs = new URLSearchParams({
      environment: envFilter,
      source: sourceFilter,
      period: periodFilter,
      strategy: strategyFilter,
      outcome: recordOutcome,
      sort: recordSort,
      page: String(recordPage),
      limit: String(recordLimit),
      ...(recordSymbolQuery.trim() ? { symbol: recordSymbolQuery.trim().toUpperCase() } : {}),
    }).toString();

    try {
      const res = await safeFetchJson<RecordsApiResponse>(`/api/training/records?${qs}`);
      if (res.ok && res.data?.ok) {
        setRecordsData(res.data);
      }
    } finally {
      setLoadingRecords(false);
    }
  }, [
    envFilter,
    sourceFilter,
    periodFilter,
    strategyFilter,
    recordOutcome,
    recordSort,
    recordPage,
    recordLimit,
    recordSymbolQuery,
  ]);

  useEffect(() => {
    void loadSummaryAndRecs();
  }, [loadSummaryAndRecs]);

  useEffect(() => {
    void loadRecords();
  }, [loadRecords]);

  useEffect(() => {
    setRecordPage(1);
  }, [envFilter, sourceFilter, periodFilter, strategyFilter, recordOutcome, recordSort, recordSymbolQuery]);

  const report = summaryData?.report ?? null;
  const bundle = recsData?.bundle ?? null;

  const sortedStrategies = useMemo(() => {
    if (!report) return [];
    const verdictMap = new Map(
      (bundle?.strategyVerdicts ?? []).map((v) => [v.strategy, v])
    );
    return [...report.byStrategy]
      .sort((a, b) => {
        const diff = a[stratSortKey] - b[stratSortKey];
        return stratSortAsc ? diff : -diff;
      })
      .map((s) => ({
        metrics: s,
        verdict: verdictMap.get(s.key),
      }));
  }, [report, bundle, stratSortKey, stratSortAsc]);

  const handleSortStrategy = (
    key: 'expectancyPct' | 'winRatePct' | 'profitFactor' | 'closedCount' | 'maxDrawdownPct'
  ) => {
    if (stratSortKey === key) {
      setStratSortAsc((prev) => !prev);
    } else {
      setStratSortKey(key);
      setStratSortAsc(false);
    }
  };

  const handleSimulateSuggestion = async (suggestion: TrainingParameterSuggestion) => {
    setSimulatingId(suggestion.id);
    setSimErrors((prev) => {
      const next = { ...prev };
      delete next[suggestion.id];
      return next;
    });

    try {
      const res = await safeFetchJson<SimulateApiResponse>(
        '/api/training/simulate',
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            symbol: suggestion.simulationConfig.symbol,
            strategy: suggestion.simulationConfig.strategy,
            timeframe: suggestion.simulationConfig.timeframe,
            lookbackBars: 500,
            holdingBars: 12,
            feePct: 0.1,
            slippagePct: 0.05,
            baselineMinScore: suggestion.simulationConfig.baselineMinScore,
            suggestedMinScore: suggestion.simulationConfig.suggestedMinScore,
            baselineStopLossPct: suggestion.simulationConfig.baselineStopLossPct,
            suggestedStopLossPct: suggestion.simulationConfig.suggestedStopLossPct,
          }),
        },
        20000
      );

      if (res.ok && res.data?.ok) {
        setSimResults((prev) => ({ ...prev, [suggestion.id]: res.data! }));
      } else {
        setSimErrors((prev) => ({
          ...prev,
          [suggestion.id]:
            res.data?.error ||
            res.error ||
            (isAr ? 'تعذرت المحاكاة على الشموع التاريخية' : 'Historical simulation failed'),
        }));
      }
    } catch (err: any) {
      setSimErrors((prev) => ({
        ...prev,
        [suggestion.id]: err?.message || 'Simulation request error',
      }));
    } finally {
      setSimulatingId(null);
    }
  };

  const handleCopySuggestion = async (s: TrainingParameterSuggestion) => {
    const snippet = JSON.stringify(
      {
        scope: s.configScope,
        param: s.paramKey,
        currentValue: s.currentValue,
        suggestedValue: s.suggestedValue,
        strategy: s.strategy,
        oosBefore: s.beforeOos,
        oosAfter: s.afterOos,
      },
      null,
      2
    );
    try {
      await navigator.clipboard.writeText(snippet);
      setCopiedId(s.id);
      setTimeout(() => setCopiedId((prev) => (prev === s.id ? null : prev)), 2000);
    } catch {
      // Ignore clipboard failures
    }
  };

  const handleManualLogApply = async (s: TrainingParameterSuggestion) => {
    if (readOnly) return;
    setLoggingId(s.id);
    try {
      await safeFetchJson('/api/training/applied-log', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          suggestionId: s.id,
          strategy: s.strategy,
          paramKey: s.paramKey,
          previousValue: s.currentValue,
          appliedValue: s.suggestedValue,
          note: isAr ? 'تم تسجيل التطبيق يدوياً للمتابعة' : 'Logged manually for tracking',
          baselineExpectancyPct: s.beforeOos.expectancyPct,
          baselineWinRatePct: s.beforeOos.winRatePct,
          baselineClosedCount: report?.overall.closedCount ?? 0,
        }),
      });
      await loadSummaryAndRecs();
    } finally {
      setLoggingId(null);
    }
  };

  const handleExportRecordsCsv = async () => {
    setExportingCsv(true);
    try {
      const qs = new URLSearchParams({
        environment: envFilter,
        source: sourceFilter,
        period: periodFilter,
        strategy: strategyFilter,
        page: '1',
        limit: '100',
      }).toString();
      const res = await safeFetchJson<RecordsApiResponse>(`/api/training/records?${qs}`);
      const rows = res.data?.items ?? recordsData?.items ?? [];
      const headers = [
        'id',
        'environment',
        'source',
        'symbol',
        'strategy',
        'timeframe',
        'entryTime',
        'exitTime',
        'entryPrice',
        'exitPrice',
        'netPnlPct',
        'netPnlUsd',
        'exitReason',
        'lossCategory',
        'durationMs',
        'maxProfitPct',
        'maxDrawdownPct',
        'score',
        'btcRegime',
        'hourUtc',
      ];
      const csvLines = [
        headers.join(','),
        ...rows.map((r) =>
          [
            r.id,
            r.environment,
            r.source,
            r.symbol,
            r.strategy,
            r.timeframe,
            new Date(r.entryTime).toISOString(),
            r.exitTime ? new Date(r.exitTime).toISOString() : '',
            r.entryPrice,
            r.exitPrice ?? '',
            r.netPnlPct,
            r.netPnlUsd ?? '',
            r.exitReason,
            r.lossCategory ?? '',
            r.durationMs,
            r.maxProfitPct,
            r.maxDrawdownPct,
            r.context.score ?? '',
            r.context.btcRegime,
            r.context.hourUtc,
          ]
            .map(escapeCsvCell)
            .join(',')
        ),
      ].join('\n');
      downloadBlob(
        `\uFEFF${csvLines}`,
        `strategy-training-records-${envFilter}-${new Date().toISOString().slice(0, 10)}.csv`,
        'text/csv;charset=utf-8;'
      );
    } finally {
      setExportingCsv(false);
    }
  };

  const handleExportReportJson = () => {
    if (!summaryData) return;
    downloadBlob(
      JSON.stringify(
        {
          exportedAt: new Date().toISOString(),
          filters: { envFilter, sourceFilter, periodFilter, strategyFilter },
          summary: summaryData,
          recommendations: bundle,
        },
        null,
        2
      ),
      `strategy-training-report-${envFilter}-${new Date().toISOString().slice(0, 10)}.json`,
      'application/json;charset=utf-8;'
    );
  };

  const tabs: Array<{ id: TrainingTabId; labelAr: string; labelEn: string }> = [
    { id: 'overview', labelAr: 'نظرة عامة', labelEn: 'Overview' },
    { id: 'strategies', labelAr: 'الاستراتيجيات', labelEn: 'Strategies' },
    { id: 'trades', labelAr: 'الرابحة والخاسرة', labelEn: 'Winners & Losers' },
    { id: 'diagnostics', labelAr: 'التشخيص', labelEn: 'Diagnostics' },
    { id: 'recommendations', labelAr: 'التوصيات', labelEn: 'Recommendations' },
    { id: 'export', labelAr: 'تصدير', labelEn: 'Export' },
  ];

  // Equity curve SVG geometry
  const equitySvg = useMemo(() => {
    const pts = report?.equityCurve ?? [];
    if (pts.length < 2) return null;
    const width = 640;
    const height = 160;
    const padX = 12;
    const padY = 14;
    const vals = pts.map((p) => p.cumulativeReturnPct);
    const minV = Math.min(0, ...vals);
    const maxV = Math.max(0.5, ...vals);
    const span = Math.max(0.01, maxV - minV);

    const coords = pts.map((p, idx) => {
      const x = padX + (idx / Math.max(1, pts.length - 1)) * (width - padX * 2);
      const y = height - padY - ((p.cumulativeReturnPct - minV) / span) * (height - padY * 2);
      return { x, y, val: p.cumulativeReturnPct };
    });

    const linePath = coords
      .map((c, i) => `${i === 0 ? 'M' : 'L'}${c.x.toFixed(1)},${c.y.toFixed(1)}`)
      .join(' ');
    const zeroY = height - padY - ((0 - minV) / span) * (height - padY * 2);
    const areaPath = `${linePath} L${coords[coords.length - 1].x.toFixed(1)},${zeroY.toFixed(1)} L${coords[0].x.toFixed(1)},${zeroY.toFixed(1)} Z`;
    const lastVal = coords[coords.length - 1].val;
    return { width, height, linePath, areaPath, zeroY, isPositive: lastVal >= 0, lastVal };
  }, [report]);

  const strategyOptions = useMemo(() => {
    if (!report) return [];
    return report.byStrategy.map((s) => ({
      key: s.key,
      label: isAr ? s.labelAr : s.labelEn,
    }));
  }, [report, isAr]);

  return (
    <div dir={isAr ? 'rtl' : 'ltr'} className="space-y-5 text-slate-200">
      {/* Header + Strict Read-Only Safeguard Notice */}
      <div className="bg-[#0B1220] border border-[#1B2942] rounded-xl p-4 sm:p-5 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-1.5">
            <div className="flex items-center gap-2.5">
              <FlaskConical className="w-5 h-5 text-[#F0B90B] shrink-0" />
              <h1 className="text-base sm:text-lg font-bold text-white tracking-tight">
                {isAr ? 'تدريب الاستراتيجيات والتحليل الكمي' : 'Strategy Training & Diagnostics'}
              </h1>
              <span className="text-[11px] font-mono px-2 py-0.5 rounded bg-emerald-500/10 text-emerald-300 border border-emerald-500/30">
                {isAr ? 'للقراءة والتحليل فقط' : 'READ-ONLY'}
              </span>
            </div>
            <p className="text-xs text-slate-400 leading-relaxed max-w-3xl">
              {isAr
                ? 'مراقبة وتجميع موحّد لجميع نتائج النظام (الحقيقية، Testnet، الورقية، الإشارات، البامب، الحيتان) لتشخيص الخسائر واقتراح تحسينات مع فحص إحصائي صارم (N ≥ 30 واختبار خارج العينة 70/30). لا يعدّل أي إعدادات ولا يرسل أوامر.'
                : 'Unified read-only collector and quantitative analyzer across real, testnet, paper, and tracked signals. Enforces N >= 30 statistical guards and 70/30 out-of-sample checks without altering configs or submitting orders.'}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {summaryData?.lastSyncAt && (
              <span className="text-[11px] font-mono tabular-nums text-slate-400">
                {isAr ? 'آخر مزامنة:' : 'Last sync:'} {formatDateTime(summaryData.lastSyncAt, lang)}
              </span>
            )}
            <button
              type="button"
              onClick={() => {
                void loadSummaryAndRecs();
                void loadRecords();
              }}
              disabled={loadingSummary}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#10192D] hover:bg-[#16223B] border border-[#1E2D47] text-xs font-semibold text-slate-200 transition-colors disabled:opacity-50"
            >
              <RefreshCw className={`w-3.5 h-3.5 text-[#F0B90B] ${loadingSummary ? 'animate-spin' : ''}`} />
              <span>{isAr ? 'تحديث وجمع السجلات' : 'Sync & Refresh'}</span>
            </button>
          </div>
        </div>

        {/* Strict Environment Isolation & Filters Bar */}
        <div className="grid grid-cols-1 md:grid-cols-4 gap-2.5 pt-2 border-t border-[#1B2942]/70">
          <div>
            <label className="block text-[11px] text-slate-400 mb-1">
              {isAr ? 'البيئة (عزل الحقيقي عن التجريبي)' : 'Environment (Strict Isolation)'}
            </label>
            <select
              value={envFilter}
              onChange={(e) => setEnvFilter(e.target.value as TrainingEnvironment | 'all')}
              className="w-full bg-[#060A13] border border-[#1E2D47] rounded-lg px-2.5 py-1.5 text-xs text-white"
            >
              <option value="all">
                {isAr ? 'الكل (مقارنة معزولة لكل بيئة)' : 'All (Separated by Environment)'}
              </option>
              <option value="live_real">{isAr ? 'حقيقي فقط (Live Real)' : 'Live Real Only'}</option>
              <option value="live_testnet">{isAr ? 'Binance Testnet فقط' : 'Binance Testnet Only'}</option>
              <option value="paper">{isAr ? 'محفظة ورقية (Paper) فقط' : 'Paper Simulation Only'}</option>
              <option value="signal_tracking">{isAr ? 'تتبع الإشارات (Scanner / Telegram)' : 'Signal Tracking Only'}</option>
            </select>
          </div>

          <div>
            <label className="block text-[11px] text-slate-400 mb-1">
              {isAr ? 'مصدر الصفقات / الإشارات' : 'Signal / Trade Source'}
            </label>
            <select
              value={sourceFilter}
              onChange={(e) => setSourceFilter(e.target.value as TrainingSource | 'all')}
              className="w-full bg-[#060A13] border border-[#1E2D47] rounded-lg px-2.5 py-1.5 text-xs text-white"
            >
              <option value="all">{isAr ? 'جميع المصادر' : 'All Sources'}</option>
              {(Object.keys(TRAINING_SOURCE_LABELS) as TrainingSource[]).map((src) => (
                <option key={src} value={src}>
                  {isAr ? TRAINING_SOURCE_LABELS[src].labelAr : TRAINING_SOURCE_LABELS[src].labelEn}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-[11px] text-slate-400 mb-1">
              {isAr ? 'الاستراتيجية' : 'Strategy'}
            </label>
            <select
              value={strategyFilter}
              onChange={(e) => setStrategyFilter(e.target.value)}
              className="w-full bg-[#060A13] border border-[#1E2D47] rounded-lg px-2.5 py-1.5 text-xs text-white"
            >
              <option value="all">{isAr ? 'كل الاستراتيجيات' : 'All Strategies'}</option>
              {strategyOptions.map((opt) => (
                <option key={opt.key} value={opt.key}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-[11px] text-slate-400 mb-1">
              {isAr ? 'الفترة الزمنية' : 'Time Window'}
            </label>
            <select
              value={periodFilter}
              onChange={(e) => setPeriodFilter(e.target.value as 'all' | '7d' | '30d' | '90d')}
              className="w-full bg-[#060A13] border border-[#1E2D47] rounded-lg px-2.5 py-1.5 text-xs text-white"
            >
              <option value="all">{isAr ? 'كل التاريخ المسجّل' : 'All History'}</option>
              <option value="7d">{isAr ? 'آخر 7 أيام' : 'Last 7 Days'}</option>
              <option value="30d">{isAr ? 'آخر 30 يوماً' : 'Last 30 Days'}</option>
              <option value="90d">{isAr ? 'آخر 90 يوماً' : 'Last 90 Days'}</option>
            </select>
          </div>
        </div>

        {/* Non-guarantee & Isolation footnote */}
        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-400 bg-[#060A13] border border-[#1B2942] rounded-lg px-3 py-2">
          <span className="flex items-center gap-1.5">
            <ShieldCheck className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
            <span>
              {isAr
                ? 'صفقات Testnet و Paper معزولة ولا تُحسب ضمن أرباح الحساب الحقيقي. الأداء السابق لا يضمن النتائج المستقبلية.'
                : 'Testnet and Paper records are strictly isolated from Live Real returns. Past performance does not guarantee future results.'}
            </span>
          </span>
          {summaryData && (
            <span className="font-mono tabular-nums text-slate-300">
              {isAr ? 'السجلات المطابقة:' : 'Matched:'}{' '}
              {summaryData.filteredRecordsCount} / {summaryData.totalStoredRecords}
            </span>
          )}
        </div>
      </div>

      {/* Error State */}
      {errorMsg && (
        <div className="bg-rose-950/30 border border-rose-500/40 rounded-xl p-4 text-xs text-rose-200 flex items-center justify-between gap-3">
          <span className="flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0" />
            <span>{errorMsg}</span>
          </span>
          <button
            type="button"
            onClick={() => void loadSummaryAndRecs()}
            className="px-3 py-1 rounded bg-rose-500/20 hover:bg-rose-500/30 text-rose-200 font-semibold"
          >
            {isAr ? 'إعادة المحاولة' : 'Retry'}
          </button>
        </div>
      )}

      {/* Navigation Tabs */}
      <div className="flex flex-wrap items-center gap-1.5 bg-[#0B1220] border border-[#1B2942] rounded-xl p-1.5">
        {tabs.map((tab) => {
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`px-3.5 py-2 rounded-lg text-xs font-semibold transition-colors ${
                active
                  ? 'bg-[#F0B90B] text-[#060A13]'
                  : 'text-slate-300 hover:bg-[#10192D] hover:text-white'
              }`}
            >
              {isAr ? tab.labelAr : tab.labelEn}
            </button>
          );
        })}
      </div>

      {/* Loading Skeleton */}
      {loadingSummary && !report && (
        <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
          {[0, 1, 2, 3].map((idx) => (
            <div
              key={idx}
              className="h-24 bg-[#0B1220] border border-[#1B2942] rounded-xl animate-pulse"
            />
          ))}
        </div>
      )}

      {/* TAB 1: OVERVIEW */}
      {activeTab === 'overview' && report && (
        <div className="space-y-5">
          {/* Environment Isolation Matrix */}
          <div className="bg-[#0B1220] border border-[#1B2942] rounded-xl p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-xs font-bold text-white flex items-center gap-2">
                <Layers className="w-4 h-4 text-[#F0B90B]" />
                <span>
                  {isAr
                    ? 'ملخص البيئات المعزولة (بدون خلط الحقيقي مع الورقي أو Testnet)'
                    : 'Isolated Environments Summary (Real / Testnet / Paper / Signals)'}
                </span>
              </h2>
              <span className="text-[11px] text-slate-400">
                {isAr ? 'اضغط على أي بطاقة لتصفية البيئة' : 'Click any environment to filter'}
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              {report.byEnvironment.map((envItem) => {
                const m = envItem.metrics;
                const isSelected = envFilter === envItem.environment;
                return (
                  <button
                    key={envItem.environment}
                    type="button"
                    onClick={() =>
                      setEnvFilter(isSelected ? 'all' : envItem.environment)
                    }
                    className={`text-start rounded-xl p-3.5 border transition-colors ${
                      isSelected
                        ? 'bg-[#10192D] border-[#F0B90B]'
                        : 'bg-[#060A13] border-[#1B2942] hover:border-slate-500'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 mb-2">
                      <span className="text-xs font-bold text-white">
                        {isAr ? envItem.labelAr : envItem.labelEn}
                      </span>
                      <span className="font-mono text-[11px] tabular-nums text-slate-400">
                        {m.closedCount} {isAr ? 'مغلق' : 'closed'}
                      </span>
                    </div>
                    {m.closedCount === 0 ? (
                      <div className="text-[11px] text-slate-500">
                        {isAr ? 'لا توجد صفقات مغلقة بعد' : 'No closed trades yet'}
                      </div>
                    ) : (
                      <div className="space-y-1 text-[11px] font-mono tabular-nums">
                        <div className="flex items-center justify-between">
                          <span className="text-slate-400">{isAr ? 'النجاح:' : 'Win Rate:'}</span>
                          <span className="text-slate-200">{m.winRatePct}%</span>
                        </div>
                        <div className="flex items-center justify-between">
                          <span className="text-slate-400">{isAr ? 'التوقع:' : 'Expectancy:'}</span>
                          <span
                            className={
                              m.expectancyPct >= 0 ? 'text-emerald-400' : 'text-rose-400'
                            }
                          >
                            {m.expectancyPct >= 0 ? '+' : ''}
                            {m.expectancyPct}%
                          </span>
                        </div>
                        <div className="flex items-center justify-between">
                          <span className="text-slate-400">PF:</span>
                          <span className="text-slate-200">{m.profitFactor}</span>
                        </div>
                      </div>
                    )}
                    {!m.sufficientSample && m.closedCount > 0 && (
                      <div className="mt-2 pt-1.5 border-t border-[#1B2942] text-[10px] text-amber-300">
                        {isAr
                          ? `عينة غير كافية (${m.closedCount}/30)`
                          : `Insufficient (${m.closedCount}/30)`}
                      </div>
                    )}
                  </button>
                );
              })}
            </div>
          </div>

          {/* 4 Main KPI Strip */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="bg-[#0B1220] border border-[#1B2942] rounded-xl p-4 space-y-1">
              <div className="text-[11px] text-slate-400">
                {isAr ? 'إجمالي الصفقات المغلقة · العائد الصافي' : 'Closed Trades · Net Return'}
              </div>
              <div
                className={`text-xl font-bold font-mono tabular-nums ${
                  report.overall.netProfitPct >= 0 ? 'text-emerald-400' : 'text-rose-400'
                }`}
              >
                {report.overall.netProfitPct >= 0 ? '+' : ''}
                {report.overall.netProfitPct}%
              </div>
              <div className="text-[11px] font-mono tabular-nums text-slate-400">
                {report.overall.closedCount} {isAr ? 'صفقة مغلقة' : 'closed'} ·{' '}
                {report.overall.netProfitUsd >= 0 ? '+' : ''}
                ${report.overall.netProfitUsd} USD
              </div>
            </div>

            <div className="bg-[#0B1220] border border-[#1B2942] rounded-xl p-4 space-y-1">
              <div className="text-[11px] text-slate-400">
                {isAr ? 'نسبة النجاح + فاصل ثقة 95% (Wilson)' : 'Win Rate + 95% Confidence Interval'}
              </div>
              <div className="text-xl font-bold font-mono tabular-nums text-white">
                {report.overall.winRatePct}%
              </div>
              <div className="text-[11px] font-mono tabular-nums text-slate-400">
                95% CI: {report.overall.winRateCiLow95Pct}% – {report.overall.winRateCiHigh95Pct}%
              </div>
            </div>

            <div className="bg-[#0B1220] border border-[#1B2942] rounded-xl p-4 space-y-1">
              <div className="text-[11px] text-slate-400">
                {isAr ? 'معامل الربح (PF) · التوقع الصافي' : 'Profit Factor · Net Expectancy'}
              </div>
              <div className="text-xl font-bold font-mono tabular-nums text-white">
                {report.overall.profitFactor}
                <span
                  className={`ms-2 text-sm ${
                    report.overall.expectancyPct >= 0 ? 'text-emerald-400' : 'text-rose-400'
                  }`}
                >
                  ({report.overall.expectancyPct >= 0 ? '+' : ''}
                  {report.overall.expectancyPct}%)
                </span>
              </div>
              <div className="text-[11px] font-mono tabular-nums text-slate-400">
                {isAr ? 'متوسط ربح:' : 'Avg Win:'} +{report.overall.avgWinPct}% ·{' '}
                {isAr ? 'متوسط خسارة:' : 'Avg Loss:'} {report.overall.avgLossPct}%
              </div>
            </div>

            <div className="bg-[#0B1220] border border-[#1B2942] rounded-xl p-4 space-y-1">
              <div className="text-[11px] text-slate-400">
                {isAr ? 'أقصى تراجع · نسبة بلوغ الهدف' : 'Max Drawdown · Target Hit Rate'}
              </div>
              <div className="text-xl font-bold font-mono tabular-nums text-rose-400">
                -{report.overall.maxDrawdownPct}%
              </div>
              <div className="text-[11px] font-mono tabular-nums text-slate-400">
                {isAr ? 'بلوغ الهدف:' : 'Target Hits:'} {report.overall.targetHitRatePct}% ·{' '}
                {isAr ? 'متوسط المدة:' : 'Avg Hold:'}{' '}
                {formatDurationCompact(report.overall.avgDurationMs, isAr)}
              </div>
            </div>
          </div>

          {/* Insufficient Overall Sample Guard Notice */}
          {!report.overall.sufficientSample && (
            <div className="bg-amber-950/25 border border-amber-500/40 rounded-xl p-3.5 text-xs text-amber-200 flex items-center gap-2.5">
              <Info className="w-4 h-4 text-amber-400 shrink-0" />
              <span>
                {isAr
                  ? `تنبيه إحصائي: العينة الحالية (${report.overall.closedCount} صفقة مغلقة) أقل من الحد الأدنى الموصى به (30 صفقة). النتائج المعروضة استرشادية فقط ولن تُصدر اقتراحات تعديل قبل بلوغ 30 صفقة.`
                  : `Statistical Guard: Current sample (${report.overall.closedCount} closed trades) is below 30. Metrics are exploratory only and parameter suggestions remain locked.`}
              </span>
            </div>
          )}

          {/* Equity Curve SVG */}
          <div className="bg-[#0B1220] border border-[#1B2942] rounded-xl p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-xs font-bold text-white flex items-center gap-2">
                <TrendingUp className="w-4 h-4 text-[#F0B90B]" />
                <span>
                  {isAr
                    ? 'منحنى العائد التراكمي الصافي (Equity Curve)'
                    : 'Net Cumulative Return Curve'}
                </span>
              </h2>
              {equitySvg && (
                <span
                  className={`text-xs font-mono tabular-nums font-bold ${
                    equitySvg.isPositive ? 'text-emerald-400' : 'text-rose-400'
                  }`}
                >
                  {equitySvg.lastVal >= 0 ? '+' : ''}
                  {equitySvg.lastVal}%
                </span>
              )}
            </div>

            {equitySvg ? (
              <svg
                viewBox={`0 0 ${equitySvg.width} ${equitySvg.height}`}
                className="w-full h-40 overflow-visible bg-[#060A13] border border-[#1B2942] rounded-lg"
              >
                <defs>
                  <linearGradient id="trEquityFill" x1="0" y1="0" x2="0" y2="1">
                    <stop
                      offset="0%"
                      stopColor={equitySvg.isPositive ? '#10B981' : '#EF4444'}
                      stopOpacity="0.30"
                    />
                    <stop
                      offset="100%"
                      stopColor={equitySvg.isPositive ? '#10B981' : '#EF4444'}
                      stopOpacity="0.02"
                    />
                  </linearGradient>
                </defs>
                <line
                  x1={12}
                  y1={equitySvg.zeroY}
                  x2={equitySvg.width - 12}
                  y2={equitySvg.zeroY}
                  stroke="#334155"
                  strokeDasharray="4 4"
                  strokeWidth="1"
                />
                <path d={equitySvg.areaPath} fill="url(#trEquityFill)" />
                <path
                  d={equitySvg.linePath}
                  fill="none"
                  stroke={equitySvg.isPositive ? '#10B981' : '#EF4444'}
                  strokeWidth="2.2"
                />
              </svg>
            ) : (
              <div className="h-32 flex items-center justify-center text-xs text-slate-500 bg-[#060A13] border border-[#1B2942] rounded-lg">
                {isAr
                  ? 'يلزم صفقتان مغلقتان على الأقل لرسم المنحنى التراكمي.'
                  : 'At least 2 closed trades are needed to plot the equity curve.'}
              </div>
            )}
          </div>

          {/* Sources Breakdown Grid */}
          <div className="bg-[#0B1220] border border-[#1B2942] rounded-xl p-4 space-y-3">
            <h2 className="text-xs font-bold text-white flex items-center gap-2">
              <Database className="w-4 h-4 text-[#F0B90B]" />
              <span>{isAr ? 'أداء كل مصدر في النظام' : 'Performance by System Source'}</span>
            </h2>
            {report.bySource.length === 0 ? (
              <div className="text-xs text-slate-400 py-6 text-center">
                {isAr ? 'لا توجد سجلات مطابقة للفلاتر الحالية.' : 'No records match current filters.'}
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                {report.bySource.map((src) => (
                  <div
                    key={src.key}
                    className="bg-[#060A13] border border-[#1B2942] rounded-lg p-3 space-y-1.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-bold text-white">
                        {isAr ? src.labelAr : src.labelEn}
                      </span>
                      <span className="text-[11px] font-mono tabular-nums text-slate-400">
                        {src.closedCount} / {src.totalCount}
                      </span>
                    </div>
                    <div className="flex items-center justify-between text-[11px] font-mono tabular-nums">
                      <span className="text-slate-400">
                        {isAr ? 'نجاح:' : 'WR:'} {src.winRatePct}%
                      </span>
                      <span
                        className={src.expectancyPct >= 0 ? 'text-emerald-400' : 'text-rose-400'}
                      >
                        Exp: {src.expectancyPct >= 0 ? '+' : ''}
                        {src.expectancyPct}%
                      </span>
                      <span className="text-slate-200">PF: {src.profitFactor}</span>
                    </div>
                    {!src.sufficientSample && (
                      <div className="text-[10px] text-amber-300">
                        {isAr ? 'غير كافٍ للحكم (< 30)' : 'Insufficient (< 30)'}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 2: STRATEGIES */}
      {activeTab === 'strategies' && report && (
        <div className="bg-[#0B1220] border border-[#1B2942] rounded-xl p-4 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-xs font-bold text-white flex items-center gap-2">
              <BarChart3 className="w-4 h-4 text-[#F0B90B]" />
              <span>{isAr ? 'جدول مقارنة الاستراتيجيات والضبط الإحصائي' : 'Strategy Comparison & Statistical Guard'}</span>
            </h2>
            <span className="text-[11px] text-slate-400">
              {isAr
                ? 'اضغط على عناوين الأعمدة للترتيب · الحد الأدنى للحكم 30 صفقة مغلقة'
                : 'Click headers to sort · Minimum 30 closed trades required for verdict confidence'}
            </span>
          </div>

          {sortedStrategies.length === 0 ? (
            <div className="py-10 text-center text-xs text-slate-400">
              {isAr ? 'لا توجد استراتيجيات مسجّلة ضمن الفلاتر الحالية.' : 'No strategy records under current filters.'}
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-start border-collapse">
                <thead>
                  <tr className="border-b border-[#1B2942] text-slate-400 text-[11px]">
                    <th className="py-2.5 px-2 text-start">{isAr ? 'الاستراتيجية' : 'Strategy'}</th>
                    <th className="py-2.5 px-2 text-start">
                      <button
                        type="button"
                        onClick={() => handleSortStrategy('closedCount')}
                        className="inline-flex items-center gap-1 hover:text-white"
                      >
                        <span>{isAr ? 'المغلقة' : 'Closed'}</span>
                        <ArrowUpDown className="w-3 h-3" />
                      </button>
                    </th>
                    <th className="py-2.5 px-2 text-start">
                      <button
                        type="button"
                        onClick={() => handleSortStrategy('winRatePct')}
                        className="inline-flex items-center gap-1 hover:text-white"
                      >
                        <span>{isAr ? 'النجاح + CI 95%' : 'Win Rate + 95% CI'}</span>
                        <ArrowUpDown className="w-3 h-3" />
                      </button>
                    </th>
                    <th className="py-2.5 px-2 text-start">
                      <button
                        type="button"
                        onClick={() => handleSortStrategy('expectancyPct')}
                        className="inline-flex items-center gap-1 hover:text-white"
                      >
                        <span>{isAr ? 'التوقع الصافي' : 'Expectancy'}</span>
                        <ArrowUpDown className="w-3 h-3" />
                      </button>
                    </th>
                    <th className="py-2.5 px-2 text-start">
                      <button
                        type="button"
                        onClick={() => handleSortStrategy('profitFactor')}
                        className="inline-flex items-center gap-1 hover:text-white"
                      >
                        <span>PF</span>
                        <ArrowUpDown className="w-3 h-3" />
                      </button>
                    </th>
                    <th className="py-2.5 px-2 text-start">
                      <button
                        type="button"
                        onClick={() => handleSortStrategy('maxDrawdownPct')}
                        className="inline-flex items-center gap-1 hover:text-white"
                      >
                        <span>{isAr ? 'أقصى تراجع' : 'Max DD'}</span>
                        <ArrowUpDown className="w-3 h-3" />
                      </button>
                    </th>
                    <th className="py-2.5 px-2 text-start">{isAr ? 'متوسط المدة' : 'Avg Hold'}</th>
                    <th className="py-2.5 px-2 text-start">{isAr ? 'التوصية والثقة' : 'Verdict & Confidence'}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#1B2942]/60 font-mono tabular-nums">
                  {sortedStrategies.map(({ metrics: s, verdict }) => {
                    const insufficient = !s.sufficientSample;
                    const verdictTone =
                      verdict?.verdict === 'enable'
                        ? 'text-emerald-400'
                        : verdict?.verdict === 'pause'
                          ? 'text-rose-400'
                          : verdict?.verdict === 'tune'
                            ? 'text-[#F0B90B]'
                            : 'text-slate-400';

                    return (
                      <tr key={s.key} className="hover:bg-[#10192D]/60">
                        <td className="py-3 px-2 font-sans">
                          <div className="font-bold text-white">
                            {isAr ? s.labelAr : s.labelEn}
                          </div>
                          <div className="text-[10px] font-mono text-slate-500">{s.key}</div>
                        </td>
                        <td className="py-3 px-2 text-slate-200">
                          {s.closedCount}{' '}
                          <span className="text-slate-500">/ {s.totalCount}</span>
                        </td>
                        <td className="py-3 px-2">
                          <div className="text-white">{s.winRatePct}%</div>
                          <div className="text-[10px] text-slate-400">
                            {s.winRateCiLow95Pct}%–{s.winRateCiHigh95Pct}%
                          </div>
                        </td>
                        <td
                          className={`py-3 px-2 font-bold ${
                            s.expectancyPct >= 0 ? 'text-emerald-400' : 'text-rose-400'
                          }`}
                        >
                          {s.expectancyPct >= 0 ? '+' : ''}
                          {s.expectancyPct}%
                        </td>
                        <td className="py-3 px-2 text-slate-200">{s.profitFactor}</td>
                        <td className="py-3 px-2 text-rose-400">-{s.maxDrawdownPct}%</td>
                        <td className="py-3 px-2 text-slate-300">
                          {formatDurationCompact(s.avgDurationMs, isAr)}
                        </td>
                        <td className="py-3 px-2 font-sans">
                          {insufficient ? (
                            <span className="text-[11px] text-amber-300">
                              {isAr
                                ? `غير كافٍ للحكم (${s.closedCount}/30)`
                                : `Insufficient (${s.closedCount}/30)`}
                            </span>
                          ) : (
                            <div className={`text-xs font-bold ${verdictTone}`}>
                              {verdict
                                ? isAr
                                  ? verdict.verdictLabelAr
                                  : verdict.verdictLabelEn
                                : isAr
                                  ? 'مكتمل'
                                  : 'Ready'}
                              <span className="ms-1.5 text-[10px] font-normal text-slate-400">
                                ·{' '}
                                {s.confidenceBadge === 'high'
                                  ? isAr
                                    ? 'ثقة عالية'
                                    : 'High Conf.'
                                  : isAr
                                    ? 'ثقة متوسطة'
                                    : 'Medium Conf.'}
                              </span>
                            </div>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* TAB 3: WINNERS & LOSERS + PAGINATED RECORDS */}
      {activeTab === 'trades' && report && (
        <div className="space-y-5">
          {/* Best 10 & Worst 10 */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div className="bg-[#0B1220] border border-[#1B2942] rounded-xl p-4 space-y-3">
              <h3 className="text-xs font-bold text-emerald-400 flex items-center gap-2">
                <ArrowUpRight className="w-4 h-4" />
                <span>{isAr ? 'أفضل 10 صفقات مغلقة' : 'Top 10 Winning Trades'}</span>
              </h3>
              {report.bestTrades.length === 0 ? (
                <div className="text-xs text-slate-500 py-4">
                  {isAr ? 'لا توجد صفقات مغلقة بعد' : 'No closed trades yet'}
                </div>
              ) : (
                <div className="divide-y divide-[#1B2942]/60 text-xs">
                  {report.bestTrades.map((tr) => (
                    <div key={tr.id} className="py-2 flex items-center justify-between gap-2">
                      <div>
                        <span className="font-bold text-white">{tr.symbol}</span>
                        <span className="text-[11px] text-slate-400 ms-2">
                          {isAr ? tr.strategyLabelAr : tr.strategyLabelEn} · {tr.environment}
                        </span>
                      </div>
                      <span className="font-mono tabular-nums font-bold text-emerald-400">
                        +{tr.netPnlPct}%
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="bg-[#0B1220] border border-[#1B2942] rounded-xl p-4 space-y-3">
              <h3 className="text-xs font-bold text-rose-400 flex items-center gap-2">
                <ArrowDownRight className="w-4 h-4" />
                <span>{isAr ? 'أسوأ 10 صفقات مغلقة وأسباب خسارتها' : 'Worst 10 Losing Trades'}</span>
              </h3>
              {report.worstTrades.length === 0 ? (
                <div className="text-xs text-slate-500 py-4">
                  {isAr ? 'لا توجد صفقات مغلقة بعد' : 'No closed trades yet'}
                </div>
              ) : (
                <div className="divide-y divide-[#1B2942]/60 text-xs">
                  {report.worstTrades.map((tr) => (
                    <div key={tr.id} className="py-2 flex items-center justify-between gap-2">
                      <div>
                        <span className="font-bold text-white">{tr.symbol}</span>
                        <span className="text-[11px] text-slate-400 ms-2">
                          {tr.lossCategory
                            ? isAr
                              ? TRAINING_LOSS_CATEGORY_LABELS[tr.lossCategory].labelAr
                              : TRAINING_LOSS_CATEGORY_LABELS[tr.lossCategory].labelEn
                            : tr.exitReason}{' '}
                          · {tr.environment}
                        </span>
                      </div>
                      <span className="font-mono tabular-nums font-bold text-rose-400">
                        {tr.netPnlPct}%
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* Paginated Full Records Ledger */}
          <div className="bg-[#0B1220] border border-[#1B2942] rounded-xl p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h3 className="text-xs font-bold text-white flex items-center gap-2">
                <Filter className="w-4 h-4 text-[#F0B90B]" />
                <span>{isAr ? 'سجل الصفقات الموحّد (مفهرس حسب البيئة)' : 'Unified Records Ledger'}</span>
              </h3>
              <div className="flex flex-wrap items-center gap-2">
                <input
                  type="text"
                  value={recordSymbolQuery}
                  onChange={(e) => setRecordSymbolQuery(e.target.value)}
                  placeholder={isAr ? 'رمز مثل SOLUSDT' : 'Symbol e.g. SOL'}
                  className="bg-[#060A13] border border-[#1E2D47] rounded-lg px-2.5 py-1.5 text-xs text-white w-32"
                />
                <select
                  value={recordOutcome}
                  onChange={(e) =>
                    setRecordOutcome(e.target.value as 'all' | 'win' | 'loss' | 'active')
                  }
                  className="bg-[#060A13] border border-[#1E2D47] rounded-lg px-2 py-1.5 text-xs text-white"
                >
                  <option value="all">{isAr ? 'كل النتائج' : 'All Outcomes'}</option>
                  <option value="win">{isAr ? 'رابحة فقط' : 'Wins Only'}</option>
                  <option value="loss">{isAr ? 'خاسرة فقط' : 'Losses Only'}</option>
                  <option value="active">{isAr ? 'مفتوحة' : 'Open'}</option>
                </select>
                <select
                  value={recordSort}
                  onChange={(e) =>
                    setRecordSort(
                      e.target.value as
                        | 'newest'
                        | 'oldest'
                        | 'pnl_desc'
                        | 'pnl_asc'
                        | 'duration_desc'
                    )
                  }
                  className="bg-[#060A13] border border-[#1E2D47] rounded-lg px-2 py-1.5 text-xs text-white"
                >
                  <option value="newest">{isAr ? 'الأحدث أولاً' : 'Newest First'}</option>
                  <option value="oldest">{isAr ? 'الأقدم أولاً' : 'Oldest First'}</option>
                  <option value="pnl_desc">{isAr ? 'أعلى ربح %' : 'Highest PnL %'}</option>
                  <option value="pnl_asc">{isAr ? 'أكبر خسارة %' : 'Lowest PnL %'}</option>
                  <option value="duration_desc">{isAr ? 'الأطول مدة' : 'Longest Duration'}</option>
                </select>
                <select
                  value={recordLimit}
                  onChange={(e) => setRecordLimit(Number(e.target.value))}
                  className="bg-[#060A13] border border-[#1E2D47] rounded-lg px-2 py-1.5 text-xs text-white font-mono"
                >
                  <option value={25}>25</option>
                  <option value={50}>50</option>
                  <option value={100}>100</option>
                </select>
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-xs text-start border-collapse">
                <thead>
                  <tr className="border-b border-[#1B2942] text-slate-400 text-[11px]">
                    <th className="py-2 px-2 text-start">{isAr ? 'الزوج · البيئة' : 'Pair · Env'}</th>
                    <th className="py-2 px-2 text-start">{isAr ? 'الاستراتيجية · المصدر' : 'Strategy · Source'}</th>
                    <th className="py-2 px-2 text-start">{isAr ? 'الدخول / الخروج' : 'Entry / Exit'}</th>
                    <th className="py-2 px-2 text-start">{isAr ? 'الصافي %' : 'Net PnL %'}</th>
                    <th className="py-2 px-2 text-start">{isAr ? 'MFE / MAE' : 'MFE / MAE'}</th>
                    <th className="py-2 px-2 text-start">{isAr ? 'السبب والتصنيف' : 'Exit & Loss Type'}</th>
                    <th className="py-2 px-2 text-start">{isAr ? 'سياق الدخول' : 'Entry Context'}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#1B2942]/60">
                  {loadingRecords && (
                    <tr>
                      <td colSpan={7} className="py-8 text-center text-slate-400">
                        {isAr ? 'جارٍ تحميل السجلات...' : 'Loading records...'}
                      </td>
                    </tr>
                  )}
                  {!loadingRecords && (!recordsData || recordsData.items.length === 0) && (
                    <tr>
                      <td colSpan={7} className="py-8 text-center text-slate-500">
                        {isAr ? 'لا توجد صفقات مطابقة للبحث.' : 'No records match your search.'}
                      </td>
                    </tr>
                  )}
                  {!loadingRecords &&
                    recordsData?.items.map((r) => (
                      <tr key={r.id} className="hover:bg-[#10192D]/50">
                        <td className="py-2.5 px-2">
                          <div className="font-bold text-white">{r.symbol}</div>
                          <div className="text-[10px] text-slate-400">
                            {isAr
                              ? TRAINING_ENVIRONMENT_LABELS[r.environment].labelAr
                              : TRAINING_ENVIRONMENT_LABELS[r.environment].labelEn}
                          </div>
                        </td>
                        <td className="py-2.5 px-2">
                          <div className="text-slate-200">
                            {isAr ? r.strategyLabelAr : r.strategyLabelEn}
                          </div>
                          <div className="text-[10px] text-slate-400">
                            {isAr
                              ? TRAINING_SOURCE_LABELS[r.source].labelAr
                              : TRAINING_SOURCE_LABELS[r.source].labelEn}{' '}
                            · {r.timeframe}
                          </div>
                        </td>
                        <td className="py-2.5 px-2 font-mono tabular-nums text-[11px]">
                          <div>{formatPrice(r.entryPrice)}</div>
                          <div className="text-slate-400">
                            {r.exitPrice ? formatPrice(r.exitPrice) : '—'} ·{' '}
                            {formatDurationCompact(r.durationMs, isAr)}
                          </div>
                        </td>
                        <td
                          className={`py-2.5 px-2 font-mono tabular-nums font-bold ${
                            r.netPnlPct >= 0 ? 'text-emerald-400' : 'text-rose-400'
                          }`}
                        >
                          {r.netPnlPct >= 0 ? '+' : ''}
                          {r.netPnlPct}%
                          {r.netPnlUsd !== null && (
                            <div className="text-[10px] font-normal text-slate-400">
                              {r.netPnlUsd >= 0 ? '+' : ''}${r.netPnlUsd}
                            </div>
                          )}
                        </td>
                        <td className="py-2.5 px-2 font-mono tabular-nums text-[11px]">
                          <span className="text-emerald-400">+{r.maxProfitPct}%</span> /{' '}
                          <span className="text-rose-400">-{r.maxDrawdownPct}%</span>
                        </td>
                        <td className="py-2.5 px-2 text-[11px]">
                          <div className="text-slate-200">{r.exitReason}</div>
                          {r.lossCategory && (
                            <div className="text-[10px] text-rose-300">
                              {isAr
                                ? TRAINING_LOSS_CATEGORY_LABELS[r.lossCategory].labelAr
                                : TRAINING_LOSS_CATEGORY_LABELS[r.lossCategory].labelEn}
                            </div>
                          )}
                        </td>
                        <td className="py-2.5 px-2 font-mono text-[10px] text-slate-400">
                          Score: {r.context.score ?? '—'} · BTC: {r.context.btcRegime} ·{' '}
                          {String(r.context.hourUtc).padStart(2, '0')}:00Z
                        </td>
                      </tr>
                    ))}
                </tbody>
              </table>
            </div>

            {recordsData && recordsData.totalPages > 1 && (
              <div className="flex items-center justify-between pt-2 border-t border-[#1B2942] text-xs">
                <span className="font-mono tabular-nums text-slate-400">
                  {isAr ? 'صفحة' : 'Page'} {recordsData.page} / {recordsData.totalPages} ·{' '}
                  {recordsData.total} {isAr ? 'سجل' : 'records'}
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={recordsData.page <= 1}
                    onClick={() => setRecordPage((p) => Math.max(1, p - 1))}
                    className="px-3 py-1 rounded bg-[#10192D] border border-[#1E2D47] text-slate-200 disabled:opacity-40"
                  >
                    {isAr ? 'السابق' : 'Prev'}
                  </button>
                  <button
                    type="button"
                    disabled={recordsData.page >= recordsData.totalPages}
                    onClick={() => setRecordPage((p) => p + 1)}
                    className="px-3 py-1 rounded bg-[#10192D] border border-[#1E2D47] text-slate-200 disabled:opacity-40"
                  >
                    {isAr ? 'التالي' : 'Next'}
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 4: DIAGNOSTICS */}
      {activeTab === 'diagnostics' && report && (
        <div className="space-y-5">
          {/* Loss Categories + Condition Correlations */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div className="bg-[#0B1220] border border-[#1B2942] rounded-xl p-4 space-y-3">
              <h3 className="text-xs font-bold text-white flex items-center gap-2">
                <TrendingDown className="w-4 h-4 text-rose-400" />
                <span>{isAr ? 'تصنيف أسباب الخسائر' : 'Loss Root-Cause Diagnostics'}</span>
              </h3>
              {report.lossDiagnostics.length === 0 ? (
                <div className="text-xs text-slate-500 py-4">
                  {isAr ? 'لا توجد خسائر مغلقة لتحليلها.' : 'No closed losses to classify.'}
                </div>
              ) : (
                <div className="space-y-2.5">
                  {report.lossDiagnostics.map((item) => (
                    <div key={item.category} className="space-y-1 text-xs">
                      <div className="flex items-center justify-between">
                        <span className="text-slate-200">
                          {isAr ? item.labelAr : item.labelEn}
                        </span>
                        <span className="font-mono tabular-nums text-rose-300">
                          {item.count} ({item.shareOfLossesPct}%) · {isAr ? 'متوسط:' : 'Avg:'}{' '}
                          {item.avgLossPct}%
                        </span>
                      </div>
                      <div className="h-1.5 bg-[#060A13] rounded-full overflow-hidden">
                        <div
                          className="h-full bg-rose-500/80"
                          style={{ width: `${Math.min(100, item.shareOfLossesPct)}%` }}
                        />
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="bg-[#0B1220] border border-[#1B2942] rounded-xl p-4 space-y-3">
              <h3 className="text-xs font-bold text-white flex items-center gap-2">
                <Activity className="w-4 h-4 text-[#F0B90B]" />
                <span>{isAr ? 'أكثر الشروط ارتباطاً بالخسارة' : 'Conditions Most Correlated With Losses'}</span>
              </h3>
              {report.lossConditionCorrelations.length === 0 ? (
                <div className="text-xs text-slate-500 py-4">
                  {isAr ? 'البيانات المتاحة لا تكفي لقياس الارتباط.' : 'Insufficient context samples for correlation.'}
                </div>
              ) : (
                <div className="divide-y divide-[#1B2942]/60 text-xs">
                  {report.lossConditionCorrelations.map((c) => (
                    <div key={c.conditionKey} className="py-2 flex items-center justify-between gap-2">
                      <div>
                        <div className="text-slate-200">{isAr ? c.labelAr : c.labelEn}</div>
                        <div className="text-[10px] font-mono text-slate-400">
                          {isAr ? 'نسبة الخسارة مع الشرط:' : 'Loss w/ condition:'}{' '}
                          {c.presentLossRatePct}% ({c.presentCount}) ·{' '}
                          {isAr ? 'بدونه:' : 'without:'} {c.absentLossRatePct}% ({c.absentCount})
                        </div>
                      </div>
                      <span
                        className={`font-mono tabular-nums font-bold ${
                          c.lossRateLiftPct > 0 ? 'text-rose-400' : 'text-emerald-400'
                        }`}
                      >
                        {c.lossRateLiftPct > 0 ? '+' : ''}
                        {c.lossRateLiftPct}%
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* Winner vs Loser Feature Comparison */}
          <div className="bg-[#0B1220] border border-[#1B2942] rounded-xl p-4 space-y-3">
            <h3 className="text-xs font-bold text-white flex items-center gap-2">
              <SlidersHorizontal className="w-4 h-4 text-[#F0B90B]" />
              <span>{isAr ? 'مقارنة ميزات الصفقات الرابحة مقابل الخاسرة' : 'Winners vs Losers Feature Comparison'}</span>
            </h3>
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-start border-collapse">
                <thead>
                  <tr className="border-b border-[#1B2942] text-slate-400 text-[11px]">
                    <th className="py-2 px-2 text-start">{isAr ? 'الميزة' : 'Feature'}</th>
                    <th className="py-2 px-2 text-start">{isAr ? 'متوسط الرابحة' : 'Winners Avg'}</th>
                    <th className="py-2 px-2 text-start">{isAr ? 'متوسط الخاسرة' : 'Losers Avg'}</th>
                    <th className="py-2 px-2 text-start">{isAr ? 'الفارق' : 'Delta'}</th>
                    <th className="py-2 px-2 text-start">{isAr ? 'القراءة الإحصائية' : 'Interpretation'}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#1B2942]/60 font-mono tabular-nums">
                  {report.winnerVsLoserFeatures.map((f) => (
                    <tr key={f.featureKey}>
                      <td className="py-2.5 px-2 font-sans font-semibold text-white">
                        {isAr ? f.labelAr : f.labelEn}
                      </td>
                      <td className="py-2.5 px-2 text-emerald-400">
                        {f.winnersAvg !== null ? formatCompactUsd(f.winnersAvg).replace('$', '') : '—'}{' '}
                        <span className="text-[10px] text-slate-500">(n={f.winnersSample})</span>
                      </td>
                      <td className="py-2.5 px-2 text-rose-400">
                        {f.losersAvg !== null ? formatCompactUsd(f.losersAvg).replace('$', '') : '—'}{' '}
                        <span className="text-[10px] text-slate-500">(n={f.losersSample})</span>
                      </td>
                      <td className="py-2.5 px-2 text-slate-200">
                        {f.delta !== null ? `${f.delta >= 0 ? '+' : ''}${f.delta}` : '—'}
                      </td>
                      <td className="py-2.5 px-2 font-sans text-slate-300 text-[11px]">
                        {isAr ? f.noteAr : f.noteEn}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* 7d Performance Degradation Monitor */}
          <div className="bg-[#0B1220] border border-[#1B2942] rounded-xl p-4 space-y-3">
            <h3 className="text-xs font-bold text-white flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 text-[#F0B90B]" />
              <span>{isAr ? 'مراقب تدهور الأداء (آخر 7 أيام مقارنة بما قبلها)' : '7-Day Performance Degradation Monitor'}</span>
            </h3>
            {report.degradationAlerts.length === 0 ? (
              <div className="text-xs text-slate-500">
                {isAr ? 'لا توجد استراتيجيات كافية للمقارنة.' : 'No strategies available for 7d comparison.'}
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {report.degradationAlerts.map((d) => (
                  <div
                    key={d.strategy}
                    className={`rounded-lg p-3 border text-xs space-y-1 ${
                      d.degraded
                        ? 'bg-rose-950/25 border-rose-500/40'
                        : 'bg-[#060A13] border-[#1B2942]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-bold text-white">{isAr ? d.labelAr : d.labelEn}</span>
                      <span
                        className={`font-mono text-[11px] font-bold ${
                          d.degraded
                            ? 'text-rose-400'
                            : d.insufficientData
                              ? 'text-slate-400'
                              : 'text-emerald-400'
                        }`}
                      >
                        {d.degraded
                          ? isAr
                            ? 'تدهور ملحوظ'
                            : 'DEGRADED'
                          : d.insufficientData
                            ? isAr
                              ? 'غير كافٍ'
                              : 'INSUFFICIENT'
                            : isAr
                              ? 'مستقر'
                              : 'STABLE'}
                      </span>
                    </div>
                    <div className="text-[11px] text-slate-300">
                      {isAr ? d.summaryAr : d.summaryEn}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* PnL Histogram + Exit Reasons + Day/Hour Heatmap */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div className="bg-[#0B1220] border border-[#1B2942] rounded-xl p-4 space-y-3">
              <h3 className="text-xs font-bold text-white">
                {isAr ? 'توزيع الأرباح والخسائر (%)' : 'PnL Distribution (%)'}
              </h3>
              <div className="space-y-2 text-xs">
                {report.pnlDistribution.map((b) => {
                  const total = Math.max(1, report.closedRecords);
                  const pct = Math.round((b.count / total) * 100);
                  const isWin = b.minPct >= 0;
                  return (
                    <div key={b.label} className="space-y-1">
                      <div className="flex items-center justify-between font-mono tabular-nums text-[11px]">
                        <span className="text-slate-300">{b.label}</span>
                        <span className="text-slate-400">
                          {b.count} ({pct}%)
                        </span>
                      </div>
                      <div className="h-2 bg-[#060A13] rounded overflow-hidden">
                        <div
                          className={`h-full ${isWin ? 'bg-emerald-500/80' : 'bg-rose-500/80'}`}
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            <div className="bg-[#0B1220] border border-[#1B2942] rounded-xl p-4 space-y-3">
              <h3 className="text-xs font-bold text-white">
                {isAr ? 'توزيع أسباب الخروج' : 'Exit Reasons Breakdown'}
              </h3>
              {report.exitReasons.length === 0 ? (
                <div className="text-xs text-slate-500">
                  {isAr ? 'لا توجد إغلاقات مسجلة' : 'No exits recorded'}
                </div>
              ) : (
                <div className="space-y-2 text-xs">
                  {report.exitReasons.map((er) => (
                    <div
                      key={er.reason}
                      className="flex items-center justify-between bg-[#060A13] border border-[#1B2942] rounded-lg px-3 py-2"
                    >
                      <span className="text-slate-200">{isAr ? er.labelAr : er.labelEn}</span>
                      <span className="font-mono tabular-nums text-white font-bold">
                        {er.count} ({er.pct}%)
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* 7x24 UTC Day/Hour Heatmap */}
          <div className="bg-[#0B1220] border border-[#1B2942] rounded-xl p-4 space-y-3">
            <h3 className="text-xs font-bold text-white">
              {isAr ? 'خريطة الأداء الحرارية (اليوم × الساعة UTC)' : 'Performance Heatmap (Day × UTC Hour)'}
            </h3>
            <div className="overflow-x-auto">
              <div className="min-w-[640px] space-y-1 text-[10px] font-mono tabular-nums">
                <div className="grid grid-cols-[64px_repeat(24,minmax(0,1fr))] gap-1 text-slate-400">
                  <div />
                  {Array.from({ length: 24 }, (_, h) => (
                    <div key={h} className="text-center">
                      {String(h).padStart(2, '0')}
                    </div>
                  ))}
                </div>
                {Array.from({ length: 7 }, (_, day) => {
                  const rowCells = report.heatmap.filter((c) => c.dayOfWeekUtc === day);
                  return (
                    <div
                      key={day}
                      className="grid grid-cols-[64px_repeat(24,minmax(0,1fr))] gap-1 items-center"
                    >
                      <div className="font-sans text-slate-300 text-[11px]">
                        {isAr ? DAY_NAMES_AR[day] : DAY_NAMES_EN[day]}
                      </div>
                      {Array.from({ length: 24 }, (_, h) => {
                        const cell = rowCells.find((c) => c.hourUtc === h);
                        const count = cell?.tradesCount ?? 0;
                        const exp = cell?.expectancyPct ?? 0;
                        const bg =
                          count === 0
                            ? 'bg-[#060A13] text-slate-600'
                            : exp > 0.2
                              ? 'bg-emerald-500/35 text-emerald-200'
                              : exp < -0.2
                                ? 'bg-rose-500/35 text-rose-200'
                                : 'bg-amber-500/25 text-amber-200';
                        return (
                          <div
                            key={h}
                            title={`${isAr ? DAY_NAMES_AR[day] : DAY_NAMES_EN[day]} ${String(h).padStart(2, '0')}:00Z | n=${count} | exp=${exp}%`}
                            className={`h-6 rounded border border-[#1B2942]/80 flex items-center justify-center ${bg}`}
                          >
                            {count > 0 ? count : ''}
                          </div>
                        );
                      })}
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* TAB 5: RECOMMENDATIONS & SIMULATOR */}
      {activeTab === 'recommendations' && bundle && (
        <div className="space-y-5">
          {/* Mandatory Non-Guarantee + Min Sample Notice */}
          <div className="bg-[#0B1220] border border-[#1B2942] rounded-xl p-4 text-xs text-slate-300 flex items-center justify-between gap-3 flex-wrap">
            <span className="flex items-center gap-2">
              <ShieldCheck className="w-4 h-4 text-[#F0B90B] shrink-0" />
              <span>{isAr ? bundle.disclaimerAr : bundle.disclaimerEn}</span>
            </span>
            <span className="font-mono text-[11px] text-slate-400">
              {isAr ? 'الحد الأدنى للعينة:' : 'Min Sample:'} N ≥ {bundle.minSampleRequired}
            </span>
          </div>

          {/* Strategy Verdicts Ranking */}
          <div className="bg-[#0B1220] border border-[#1B2942] rounded-xl p-4 space-y-3">
            <h2 className="text-xs font-bold text-white flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 text-[#F0B90B]" />
              <span>{isAr ? 'ترتيب الاستراتيجيات وتوصية كل استراتيجية' : 'Strategy Ranking & Verdicts'}</span>
            </h2>

            {bundle.strategyVerdicts.length === 0 ? (
              <div className="text-xs text-slate-500 py-4">
                {isAr ? 'لا توجد استراتيجيات مرصودة بعد.' : 'No strategies evaluated yet.'}
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {bundle.strategyVerdicts.map((v) => {
                  const tone =
                    v.verdict === 'enable'
                      ? 'border-emerald-500/40 bg-emerald-950/15'
                      : v.verdict === 'pause'
                        ? 'border-rose-500/40 bg-rose-950/15'
                        : v.verdict === 'tune'
                          ? 'border-amber-500/40 bg-amber-950/10'
                          : 'border-[#1B2942] bg-[#060A13]';
                  const badgeColor =
                    v.verdict === 'enable'
                      ? 'text-emerald-400'
                      : v.verdict === 'pause'
                        ? 'text-rose-400'
                        : v.verdict === 'tune'
                          ? 'text-[#F0B90B]'
                          : 'text-slate-400';

                  return (
                    <div key={v.strategy} className={`rounded-xl border p-3.5 space-y-2 ${tone}`}>
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <span className="font-mono text-[11px] text-slate-400">#{v.rank}</span>
                          <span className="text-xs font-bold text-white">
                            {isAr ? v.labelAr : v.labelEn}
                          </span>
                        </div>
                        <span className={`text-xs font-bold inline-flex items-center gap-1 ${badgeColor}`}>
                          {v.verdict === 'pause' && <PauseCircle className="w-3.5 h-3.5" />}
                          <span>{isAr ? v.verdictLabelAr : v.verdictLabelEn}</span>
                        </span>
                      </div>
                      <p className="text-[11px] text-slate-300 leading-relaxed">
                        {isAr ? v.rationaleAr : v.rationaleEn}
                      </p>
                      <div className="flex flex-wrap items-center gap-3 text-[11px] font-mono tabular-nums text-slate-400">
                        <span>N={v.closedTrades}</span>
                        <span>WR={v.winRatePct}% ({v.ciLow95Pct}–{v.ciHigh95Pct}%)</span>
                        <span>Exp={v.expectancyPct >= 0 ? '+' : ''}{v.expectancyPct}%</span>
                        <span>PF={v.profitFactor}</span>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Concrete Parameter Suggestions (Only when N >= 30) */}
          <div className="bg-[#0B1220] border border-[#1B2942] rounded-xl p-4 space-y-4">
            <h2 className="text-xs font-bold text-white flex items-center gap-2">
              <SlidersHorizontal className="w-4 h-4 text-[#F0B90B]" />
              <span>
                {isAr
                  ? 'اقتراحات تعديل ملموسة (مختبرة على تقسيم 70% تدريب / 30% اختبار خارجي)'
                  : 'Concrete Parameter Suggestions (Validated via 70/30 Train/OOS Split)'}
              </span>
            </h2>

            {bundle.parameterSuggestions.length === 0 ? (
              <div className="bg-[#060A13] border border-[#1B2942] rounded-xl p-5 text-xs text-slate-300 space-y-1.5">
                <div className="font-bold text-amber-300">
                  {isAr
                    ? 'غير كافٍ للحكم — لا توجد اقتراحات تعديل نشطة حالياً'
                    : 'Insufficient Data — No Active Tuning Suggestions Yet'}
                </div>
                <p className="text-slate-400">
                  {isAr
                    ? `وفق الضوابط الإحصائية الصارمة، لا تُولَّد اقتراحات تعديل المعاملات لأي عينة تقل عن ${bundle.minSampleRequired} صفقة مغلقة أو عندما لا يثبت الاختبار الخارجي (30%) تحسناً حقيقياً.`
                    : `Per strict statistical safeguards, parameter suggestions are withheld until >= ${bundle.minSampleRequired} closed trades exist and out-of-sample (30%) improvement is confirmed.`}
                </p>
              </div>
            ) : (
              <div className="space-y-4">
                {bundle.parameterSuggestions.map((s) => {
                  const sim = simResults[s.id];
                  const simErr = simErrors[s.id];
                  return (
                    <div
                      key={s.id}
                      className="bg-[#060A13] border border-[#1B2942] rounded-xl p-4 space-y-3"
                    >
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <div className="space-y-1">
                          <div className="flex items-center gap-2">
                            <span
                              className={`text-[10px] font-mono uppercase px-1.5 py-0.5 rounded border ${
                                s.priority === 'high'
                                  ? 'border-emerald-500/40 text-emerald-300'
                                  : 'border-amber-500/40 text-amber-300'
                              }`}
                            >
                              {s.priority}
                            </span>
                            <h3 className="text-sm font-bold text-white">
                              {isAr ? s.titleAr : s.titleEn}
                            </h3>
                          </div>
                          <p className="text-xs text-slate-300">
                            {isAr ? s.descriptionAr : s.descriptionEn}
                          </p>
                        </div>

                        <div className="font-mono tabular-nums text-xs bg-[#0B1220] border border-[#1B2942] rounded-lg px-3 py-2 text-end">
                          <div className="text-slate-400 text-[10px]">{s.paramKey}</div>
                          <div>
                            <span className="text-slate-400">{String(s.currentValue)}</span>
                            <span className="mx-1.5 text-[#F0B90B]">→</span>
                            <span className="text-emerald-400 font-bold">
                              {String(s.suggestedValue)}
                            </span>
                          </div>
                        </div>
                      </div>

                      {/* Train/OOS Proof */}
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs font-mono tabular-nums">
                        <div className="bg-[#0B1220] border border-[#1B2942] rounded-lg p-3 space-y-1">
                          <div className="font-sans text-[11px] text-slate-400">
                            {isAr
                              ? `الاختبار الخارجي قبل التعديل (Train=${s.trainSampleCount}, OOS=${s.oosSampleCount})`
                              : `Out-of-Sample Before (Train=${s.trainSampleCount}, OOS=${s.oosSampleCount})`}
                          </div>
                          <div className="text-slate-200">
                            n={s.beforeOos.tradesCount} · WR={s.beforeOos.winRatePct}% · Exp=
                            {s.beforeOos.expectancyPct}% · PF={s.beforeOos.profitFactor}
                          </div>
                        </div>

                        <div className="bg-[#0B1220] border border-[#1B2942] rounded-lg p-3 space-y-1">
                          <div className="font-sans text-[11px] text-slate-400">
                            {isAr ? 'الاختبار الخارجي بعد التعديل المتوقع' : 'Out-of-Sample After'}
                          </div>
                          <div className="text-emerald-400">
                            n={s.afterOos.tradesCount} · WR={s.afterOos.winRatePct}% · Exp=
                            {s.afterOos.expectancyPct}% · PF={s.afterOos.profitFactor}
                          </div>
                        </div>
                      </div>

                      {/* Overfitting Warning */}
                      {s.overfittingWarningAr && (
                        <div className="text-[11px] text-amber-300 bg-amber-950/20 border border-amber-500/30 rounded-lg px-3 py-2 flex items-center gap-2">
                          <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                          <span>{isAr ? s.overfittingWarningAr : s.overfittingWarningEn}</span>
                        </div>
                      )}

                      {/* Manual Actions Row (NO Auto-Apply) */}
                      <div className="flex flex-wrap items-center gap-2 pt-1">
                        <button
                          type="button"
                          onClick={() => void handleSimulateSuggestion(s)}
                          disabled={simulatingId === s.id}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#10192D] hover:bg-[#16223B] border border-[#1E2D47] text-xs font-semibold text-[#F0B90B] disabled:opacity-50"
                        >
                          <FlaskConical className="w-3.5 h-3.5" />
                          <span>
                            {simulatingId === s.id
                              ? isAr
                                ? 'جارٍ الاختبار على Binance...'
                                : 'Simulating...'
                              : isAr
                                ? 'اختبر الاقتراح (قبل/بعد)'
                                : 'Test Suggestion (Backtest)'}
                          </span>
                        </button>

                        <button
                          type="button"
                          onClick={() => void handleCopySuggestion(s)}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#10192D] hover:bg-[#16223B] border border-[#1E2D47] text-xs text-slate-200"
                        >
                          {copiedId === s.id ? (
                            <Check className="w-3.5 h-3.5 text-emerald-400" />
                          ) : (
                            <ClipboardCopy className="w-3.5 h-3.5" />
                          )}
                          <span>
                            {copiedId === s.id
                              ? isAr
                                ? 'تم النسخ'
                                : 'Copied'
                              : isAr
                                ? 'نسخ الإعداد'
                                : 'Copy Setting'}
                          </span>
                        </button>

                        {onOpenSettingsWithProposal && !readOnly && (
                          <button
                            type="button"
                            onClick={() => onOpenSettingsWithProposal(s)}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#F0B90B] hover:bg-[#D9A709] text-[#060A13] text-xs font-bold"
                          >
                            <ExternalLink className="w-3.5 h-3.5" />
                            <span>
                              {isAr
                                ? 'فتح الإعدادات بالقيمة المقترحة'
                                : 'Open Settings With Proposal'}
                            </span>
                          </button>
                        )}

                        {!readOnly && (
                          <button
                            type="button"
                            disabled={loggingId === s.id}
                            onClick={() => void handleManualLogApply(s)}
                            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-transparent border border-[#1B2942] hover:border-slate-500 text-[11px] text-slate-300 disabled:opacity-50"
                          >
                            <span>
                              {isAr ? 'تسجيل التطبيق يدوياً' : 'Log Applied Manually'}
                            </span>
                          </button>
                        )}
                      </div>

                      {simErr && (
                        <div className="text-[11px] text-rose-300 bg-rose-950/25 border border-rose-500/30 rounded-lg px-3 py-2">
                          {simErr}
                        </div>
                      )}

                      {/* Backtest Simulation Result Comparison */}
                      {sim && (
                        <div className="bg-[#0B1220] border border-[#1B2942] rounded-lg p-3 space-y-2 text-xs font-mono tabular-nums">
                          <div className="font-sans text-[11px] font-bold text-[#F0B90B]">
                            {isAr
                              ? `نتيجة المحاكاة التاريخية (${sim.symbol} · ${sim.timeframe} · ${sim.barsCount} شمعة مغلقة)`
                              : `Historical Backtest Comparison (${sim.symbol} · ${sim.timeframe} · ${sim.barsCount} closed bars)`}
                          </div>
                          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-[11px]">
                            <div>
                              <span className="text-slate-400">{isAr ? 'قبل:' : 'Before:'}</span>{' '}
                              {sim.before.signalCount} sig · WR={sim.before.winRateAfterFeesPct}% · Exp=
                              {sim.before.expectancyPct ?? 0}% · PF={sim.before.profitFactor ?? 0}
                            </div>
                            <div>
                              <span className="text-slate-400">{isAr ? 'بعد:' : 'After:'}</span>{' '}
                              {sim.after.signalCount} sig · WR={sim.after.winRateAfterFeesPct}% · Exp=
                              {sim.after.expectancyPct ?? 0}% · PF={sim.after.profitFactor ?? 0}
                            </div>
                            <div
                              className={
                                sim.delta.expectancyPct >= 0
                                  ? 'text-emerald-400 font-bold'
                                  : 'text-rose-400 font-bold'
                              }
                            >
                              Delta Exp: {sim.delta.expectancyPct >= 0 ? '+' : ''}
                              {sim.delta.expectancyPct}% · WR: {sim.delta.winRatePct >= 0 ? '+' : ''}
                              {sim.delta.winRatePct}%
                            </div>
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Applied History Tracking */}
          {bundle.appliedHistory.length > 0 && (
            <div className="bg-[#0B1220] border border-[#1B2942] rounded-xl p-4 space-y-3">
              <h3 className="text-xs font-bold text-white">
                {isAr
                  ? 'سجل التوصيات المطبقة يدوياً ومراقبة الأثر بعدها'
                  : 'Manually Applied Recommendations & Post-Apply Monitor'}
              </h3>
              <div className="divide-y divide-[#1B2942]/60 text-xs">
                {bundle.appliedHistory.map((item) => (
                  <div
                    key={item.id}
                    className="py-2.5 flex flex-wrap items-center justify-between gap-2"
                  >
                    <div>
                      <span className="font-bold text-white">{item.paramKey}</span>{' '}
                      <span className="font-mono text-slate-400">
                        ({String(item.previousValue)} → {String(item.appliedValue)})
                      </span>
                      <div className="text-[11px] text-slate-400">
                        {formatDateTime(item.appliedAt, lang)} · {item.note}
                      </div>
                    </div>
                    <div className="font-mono tabular-nums text-[11px] text-slate-300">
                      {isAr ? 'بعد التطبيق:' : 'Post-apply:'} {item.postApplyClosedCount}{' '}
                      {isAr ? 'صفقات' : 'trades'} ·{' '}
                      {item.postApplyExpectancyPct !== null
                        ? `Exp ${item.postApplyExpectancyPct}%`
                        : isAr
                          ? 'بانتظار صفقات جديدة'
                          : 'Awaiting new closed trades'}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* TAB 6: EXPORT */}
      {activeTab === 'export' && (
        <div className="bg-[#0B1220] border border-[#1B2942] rounded-xl p-5 space-y-4">
          <div className="space-y-1">
            <h2 className="text-sm font-bold text-white flex items-center gap-2">
              <Download className="w-4 h-4 text-[#F0B90B]" />
              <span>{isAr ? 'تصدير بيانات التدريب والتقارير' : 'Export Training Data & Reports'}</span>
            </h2>
            <p className="text-xs text-slate-400">
              {isAr
                ? 'تصدر الملفات حسب الفلاتر المحددة أعلاه (البيئة، المصدر، الاستراتيجية، الفترة) بصيغة CSV متوافقة مع Excel أو JSON للتحليل الخارجي.'
                : 'Exports respect your active Environment/Source/Period filters in Excel-safe UTF-8 CSV or structured JSON.'}
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <button
              type="button"
              onClick={() => void handleExportRecordsCsv()}
              disabled={exportingCsv}
              className="flex items-center justify-between p-4 rounded-xl bg-[#060A13] border border-[#1B2942] hover:border-[#F0B90B] text-start transition-colors"
            >
              <div className="space-y-1">
                <div className="text-xs font-bold text-white">
                  {isAr ? 'تصدير سجل الصفقات (CSV)' : 'Export Unified Records (CSV)'}
                </div>
                <div className="text-[11px] text-slate-400">
                  {isAr ? 'حتى 100 سجل مطابق مع السياق وتصنيف الخسائر' : 'Up to 100 filtered records with entry context and loss tags'}
                </div>
              </div>
              <Download className="w-4 h-4 text-[#F0B90B]" />
            </button>

            <button
              type="button"
              onClick={handleExportReportJson}
              disabled={!summaryData}
              className="flex items-center justify-between p-4 rounded-xl bg-[#060A13] border border-[#1B2942] hover:border-[#F0B90B] text-start transition-colors"
            >
              <div className="space-y-1">
                <div className="text-xs font-bold text-white">
                  {isAr ? 'تصدير التقرير الكمي والتوصيات (JSON)' : 'Export Full Diagnostics & Verdicts (JSON)'}
                </div>
                <div className="text-[11px] text-slate-400">
                  {isAr ? 'يتضمن المقاييس، الميزات، التدهور، واختبار 70/30' : 'Includes metrics, features, degradation, and 70/30 OOS suggestions'}
                </div>
              </div>
              <Download className="w-4 h-4 text-[#F0B90B]" />
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
