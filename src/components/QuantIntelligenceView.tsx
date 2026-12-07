import {
  Activity,
  ArrowUpRight,
  BarChart3,
  BookOpen,
  BrainCircuit,
  CheckCircle2,
  Clock,
  Compass,
  Download,
  FlaskConical,
  Globe,
  LineChart,
  Play,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
  Sliders,
  Target,
  TrendingUp,
} from 'lucide-react';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { safeFetchJson } from '../engine/binanceClient.ts';
import { DEFAULT_PRE_EXPLOSION_WEIGHTS } from '../engine/defaultSettings.ts';
import {
  answerFiveTradeQuestions,
  buildQuantStrategyPlaybooks,
  buildUnifiedPerformanceLedger,
  evaluateAdaptiveIntelligence,
  huntEarlyOpportunities,
} from '../engine/quantIntelligence.ts';
import { compareSignalsDescending } from '../engine/scoring.ts';
import type {
  AdaptiveIntelligenceState,
  BacktestStrategyId,
  BtcRegimeSnapshot,
  EarlyOpportunityCandidate,
  Language,
  PaperPortfolioState,
  PreExplosionWeights,
  QuantFiveQuestionsAnswer,
  QuantPerformanceLedger,
  QuantStrategyArchetypeId,
  StrategyLabExperiment,
  Timeframe,
  TrackedSignalRecord,
  UnifiedScanResult,
} from '../engine/types.ts';
import { formatCompactUsd, formatDateTime, formatPct, formatPrice } from '../utils/format.ts';

type QuantTabId = 'countdown_strategies' | 'performance' | 'lab' | 'adaptive_global';

interface QuantIntelligenceViewProps {
  results: UnifiedScanResult[];
  trackedSignals: TrackedSignalRecord[];
  paperPortfolio: PaperPortfolioState;
  btcRegime: BtcRegimeSnapshot | null;
  availableSymbols: string[];
  initialSymbol?: string | null;
  preExplosionWeights?: PreExplosionWeights;
  lang: Language;
  onToggleLang: () => void;
  onOpenChart: (symbol: string, tf?: Timeframe) => void;
  onInspectSignal: (symbol: string) => void;
  onRefreshGlobalData: () => Promise<void> | void;
  readOnly?: boolean;
  researchOnly?: boolean;
}

interface OverviewApiResponse {
  ok: boolean;
  ledger: QuantPerformanceLedger;
  earlyOpportunities: EarlyOpportunityCandidate[];
  selectedFiveQuestions: QuantFiveQuestionsAnswer | null;
  experiments: StrategyLabExperiment[];
  adaptiveState: AdaptiveIntelligenceState;
  currentWeights: PreExplosionWeights;
  currentMinEntryScore: number;
}

function formatCountdownClock(remainingSec: number): string {
  const safe = Math.max(0, Math.floor(remainingSec));
  const hrs = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  const secs = safe % 60;
  const mm = String(mins).padStart(2, '0');
  const ss = String(secs).padStart(2, '0');
  if (hrs > 0) {
    return `${String(hrs).padStart(2, '0')}:${mm}:${ss}`;
  }
  return `${mm}:${ss}`;
}

export const QuantIntelligenceView: React.FC<QuantIntelligenceViewProps> = ({
  results,
  trackedSignals,
  paperPortfolio,
  btcRegime,
  availableSymbols,
  initialSymbol,
  preExplosionWeights,
  lang,
  onToggleLang,
  onOpenChart,
  onInspectSignal,
  onRefreshGlobalData,
  readOnly = false,
  researchOnly = false,
}) => {
  const isAr = lang === 'ar';
  const [activeTab, setActiveTab] = useState<QuantTabId>('countdown_strategies');
  const [strategyFilter, setStrategyFilter] = useState<QuantStrategyArchetypeId | 'all'>('all');
  const [selectedSymbol, setSelectedSymbol] = useState<string>(initialSymbol || '');
  const [symbolSearch, setSymbolSearch] = useState('');
  const [loadingOverview, setLoadingOverview] = useState(false);
  const [serverData, setServerData] = useState<OverviewApiResponse | null>(null);
  const [tickNowMs, setTickNowMs] = useState<number>(() => Date.now());
  const inspectionRef = useRef<HTMLElement | null>(null);

  const [actionMsg, setActionMsg] = useState<{
    ok: boolean;
    text: string;
  } | null>(null);

  // Phase 3 Strategy Lab state
  const [labSymbol, setLabSymbol] = useState<string>(
    initialSymbol || availableSymbols[0] || 'SOLUSDT'
  );
  const [labTimeframe, setLabTimeframe] = useState<Timeframe>('15m');
  const [labStrategy, setLabStrategy] = useState<BacktestStrategyId>('preExplosion');
  const [labHypothesis, setLabHypothesis] = useState<string>('');
  const [labBaselineScore, setLabBaselineScore] = useState<number>(70);
  const [labCandidateScore, setLabCandidateScore] = useState<number>(76);
  const [labHoldingBars, setLabHoldingBars] = useState<number>(10);
  const [labSlPct, setLabSlPct] = useState<string>('2.0');
  const [labTpPct, setLabTpPct] = useState<string>('4.2');
  const [labRunning, setLabRunning] = useState(false);
  const [adaptiveBusy, setAdaptiveBusy] = useState(false);

  // Live 1-second timer powering all coin countdowns smoothly without layout shift
  useEffect(() => {
    const id = window.setInterval(() => {
      setTickNowMs(Date.now());
    }, 1000);
    return () => window.clearInterval(id);
  }, []);

  useEffect(() => {
    if (initialSymbol) {
      setSelectedSymbol(initialSymbol);
      setLabSymbol(initialSymbol);
    }
  }, [initialSymbol]);

  const fetchOverview = useCallback(async (sym?: string) => {
    setLoadingOverview(true);
    const q = sym ? `?symbol=${encodeURIComponent(sym)}` : '';
    const res = await safeFetchJson<OverviewApiResponse>(
      `/api/quant/overview${q}`,
      undefined,
      6000
    );
    if (res.ok && res.data?.ok) {
      setServerData(res.data);
    }
    setLoadingOverview(false);
  }, []);

  useEffect(() => {
    void fetchOverview(selectedSymbol || undefined);
  }, [fetchOverview, selectedSymbol]);

  const localLedger = useMemo(
    () =>
      buildUnifiedPerformanceLedger({
        trackedSignals,
        paperPositions: paperPortfolio.positions,
      }),
    [trackedSignals, paperPortfolio.positions]
  );

  const ledger = serverData?.ledger ?? localLedger;
  const experiments = serverData?.experiments ?? [];

  const adaptiveState = useMemo(() => {
    if (serverData?.adaptiveState) return serverData.adaptiveState;
    return evaluateAdaptiveIntelligence({
      ledger,
      experiments,
      currentWeights: preExplosionWeights ?? DEFAULT_PRE_EXPLOSION_WEIGHTS,
      currentMinEntryScore: paperPortfolio.config.minEntryScore ?? 64,
    });
  }, [
    serverData?.adaptiveState,
    ledger,
    experiments,
    preExplosionWeights,
    paperPortfolio.config.minEntryScore,
  ]);

  // Stabilize baseline anchor timestamp so countdowns tick smoothly between scans
  const scanAnchorRef = useRef<number>(Date.now());
  useEffect(() => {
    scanAnchorRef.current = Date.now();
  }, [results]);

  const allEarlyOpportunities = useMemo(() => {
    if (results.length > 0) {
      return huntEarlyOpportunities({
        results,
        ledger,
        btcRegime,
        adaptiveState,
        limit: 50,
        nowMs: scanAnchorRef.current,
      });
    }
    return serverData?.earlyOpportunities ?? [];
  }, [results, ledger, btcRegime, adaptiveState, serverData?.earlyOpportunities]);

  const playbooks = useMemo(
    () => buildQuantStrategyPlaybooks(ledger, allEarlyOpportunities),
    [ledger, allEarlyOpportunities]
  );

  const visibleOpportunities = useMemo(() => {
    const q = symbolSearch.trim().toUpperCase();
    return allEarlyOpportunities
      .filter((item) => {
        if (strategyFilter !== 'all' && item.strategyArchetype !== strategyFilter) {
          return false;
        }
        if (q && !item.symbol.includes(q)) return false;
        return true;
      })
      .map((item) => {
        const liveSecLeft = Math.max(
          0,
          Math.ceil((item.triggerDeadlineMs - tickNowMs) / 1000)
        );
        const candleSecLeft = Math.max(
          0,
          Math.ceil((item.candleCloseAtMs - tickNowMs) / 1000)
        );
        return {
          ...item,
          liveSecLeft,
          candleSecLeft,
        };
      });
  }, [allEarlyOpportunities, strategyFilter, symbolSearch, tickNowMs]);

  const activePlaybook = useMemo(
    () =>
      strategyFilter === 'all'
        ? null
        : playbooks.find((p) => p.id === strategyFilter) || null,
    [playbooks, strategyFilter]
  );

  const rankedCoins = useMemo(
    () => [...results].sort(compareSignalsDescending),
    [results]
  );

  const resolvedTargetSymbol = useMemo(() => {
    if (selectedSymbol && results.some((r) => r.symbol === selectedSymbol)) {
      return selectedSymbol;
    }
    if (visibleOpportunities[0]?.symbol) return visibleOpportunities[0].symbol;
    if (allEarlyOpportunities[0]?.symbol) return allEarlyOpportunities[0].symbol;
    return rankedCoins[0]?.symbol || '';
  }, [
    selectedSymbol,
    results,
    visibleOpportunities,
    allEarlyOpportunities,
    rankedCoins,
  ]);

  const activeFiveQ: QuantFiveQuestionsAnswer | null = useMemo(() => {
    const coin = results.find((r) => r.symbol === resolvedTargetSymbol);
    if (coin) {
      return answerFiveTradeQuestions({
        coin,
        allResults: results,
        ledger,
        btcRegime,
        adaptiveState,
      });
    }
    if (
      serverData?.selectedFiveQuestions &&
      serverData.selectedFiveQuestions.symbol === resolvedTargetSymbol
    ) {
      return serverData.selectedFiveQuestions;
    }
    return null;
  }, [
    results,
    resolvedTargetSymbol,
    ledger,
    btcRegime,
    adaptiveState,
    serverData?.selectedFiveQuestions,
  ]);

  const activeOpportunityEntry = useMemo(
    () =>
      allEarlyOpportunities.find((o) => o.symbol === resolvedTargetSymbol) || null,
    [allEarlyOpportunities, resolvedTargetSymbol]
  );

  const handleSelectAndInspect = (sym: string) => {
    setSelectedSymbol(sym);
    window.setTimeout(() => {
      inspectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 50);
  };

  const handleRunLab = async (e: React.FormEvent) => {
    e.preventDefault();
    setLabRunning(true);
    setActionMsg(null);
    const parsedSl = Number(labSlPct);
    const parsedTp = Number(labTpPct);
    const res = await safeFetchJson<{
      ok: boolean;
      error?: string;
      experiment?: StrategyLabExperiment;
      experiments?: StrategyLabExperiment[];
    }>(
      '/api/quant/strategy-lab/run',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          symbol: labSymbol,
          timeframe: labTimeframe,
          strategy: labStrategy,
          hypothesisName:
            labHypothesis.trim() || `${labSymbol} ${labStrategy} (${labTimeframe})`,
          lookbackBars: 360,
          baselineMinScore: labBaselineScore,
          candidateMinScore: labCandidateScore,
          candidateHoldingBars: labHoldingBars,
          candidateSlPct:
            Number.isFinite(parsedSl) && parsedSl > 0 ? parsedSl : undefined,
          candidateTpPct:
            Number.isFinite(parsedTp) && parsedTp > 0 ? parsedTp : undefined,
        }),
      },
      12000
    );
    setLabRunning(false);
    if (res.ok && res.data?.ok && res.data.experiment) {
      setActionMsg({
        ok: res.data.experiment.approvedForDeploy,
        text: isAr
          ? res.data.experiment.gateReasonAr
          : res.data.experiment.gateReasonEn,
      });
      await fetchOverview(resolvedTargetSymbol || undefined);
    } else {
      setActionMsg({
        ok: false,
        text:
          res.data?.error ||
          (isAr
            ? 'تعذر تنفيذ اختبار المختبر على الخادم'
            : 'Strategy Lab run failed'),
      });
    }
  };

  const handleApplyAdaptive = async () => {
    setAdaptiveBusy(true);
    setActionMsg(null);
    const res = await safeFetchJson<{
      ok: boolean;
      appliedCount?: number;
      error?: string;
    }>(
      '/api/quant/adaptive/apply',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: '{}',
      },
      6000
    );
    setAdaptiveBusy(false);
    if (res.ok && res.data?.ok) {
      setActionMsg({
        ok: true,
        text: isAr
          ? `تم تطبيق التحديثات التكيفية المنضبطة بنجاح (${res.data.appliedCount ?? 0} تغييرات).`
          : `Applied disciplined adaptive policy (${res.data.appliedCount ?? 0} updates).`,
      });
      await Promise.all([
        fetchOverview(resolvedTargetSymbol || undefined),
        onRefreshGlobalData(),
      ]);
    } else {
      setActionMsg({
        ok: false,
        text:
          res.data?.error ||
          (isAr ? 'تعذر تطبيق التعديلات' : 'Failed to apply policy'),
      });
    }
  };

  const handleResetAdaptive = async () => {
    setAdaptiveBusy(true);
    setActionMsg(null);
    const res = await safeFetchJson<{ ok: boolean; error?: string }>(
      '/api/quant/adaptive/reset',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: '{}',
      },
      6000
    );
    setAdaptiveBusy(false);
    if (res.ok && res.data?.ok) {
      setActionMsg({
        ok: true,
        text: isAr
          ? 'تمت استعادة الأوزان المؤسسية المرجعية بنجاح.'
          : 'Restored baseline institutional policy weights.',
      });
      await Promise.all([
        fetchOverview(resolvedTargetSymbol || undefined),
        onRefreshGlobalData(),
      ]);
    } else {
      setActionMsg({
        ok: false,
        text:
          res.data?.error ||
          (isAr ? 'تعذر استعادة المرجع' : 'Failed to reset policy'),
      });
    }
  };

  const handleExportReport = () => {
    const report = {
      brand: 'SCALPINGDZ — QUANT INTELLIGENCE',
      tagline: 'The Intelligence Behind Every Trade',
      exportedAt: new Date().toISOString(),
      playbooks,
      nearestCountdownOpportunities: visibleOpportunities,
      ledgerSummary: {
        totalRecords: ledger.totalRecords,
        resolvedRecords: ledger.resolvedRecords,
        overallWinRatePct: ledger.overallWinRatePct,
        overallProfitFactor: ledger.overallProfitFactor,
        overallExpectancyPct: ledger.overallExpectancyPct,
        strategies: ledger.strategies,
        failurePatterns: ledger.failurePatterns,
      },
      adaptiveState,
      experiments,
      activeFiveQuestions: activeFiveQ,
    };
    const blob = new Blob([JSON.stringify(report, null, 2)], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `scalpingdz-quant-intelligence-${Date.now()}.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const verdictMeta = (action: QuantFiveQuestionsAnswer['verdictAction']) => {
    if (researchOnly) {
      if (action === 'enter_now') return { text: isAr ? 'بيانات بحثية — ليست توصية' : 'Research evidence — not a recommendation', cls: 'text-cyan-200' };
      if (action === 'wait_pullback') return { text: isAr ? 'تحتاج إلى أدلة إضافية' : 'Additional evidence required', cls: 'text-amber-200' };
      if (action === 'avoid') return { text: isAr ? 'إشارة مخاطر — راجع الأسباب' : 'Risk flag — review the evidence', cls: 'text-rose-300' };
      return { text: isAr ? 'مراقبة بحثية' : 'Research monitoring', cls: 'text-sky-300' };
    }
    if (action === 'enter_now') {
      return {
        text: isAr ? 'جاهز للدخول الفوري' : 'Enter Now (Ready)',
        cls: 'text-[#10B981]',
      };
    }
    if (action === 'wait_pullback') {
      return {
        text: isAr ? 'انتظر تراجعاً طفيفاً' : 'Wait Pullback',
        cls: 'text-[#F0B90B]',
      };
    }
    if (action === 'avoid') {
      return {
        text: isAr ? 'تجنب الدخول حالياً' : 'Hold Off (Risk Alert)',
        cls: 'text-rose-400',
      };
    }
    return {
      text: isAr ? 'مراقبة مبكرة قيد التجهيز' : 'Early Coil Developing',
      cls: 'text-sky-300',
    };
  };

  const nearestOpportunity = visibleOpportunities[0] ?? null;

  const tabs: Array<{
    id: QuantTabId;
    labelAr: string;
    labelEn: string;
    icon: React.FC<{ className?: string }>;
  }> = [
    {
      id: 'countdown_strategies',
      labelAr: 'الفرص بالعداد اللحظي والاستراتيجيات',
      labelEn: 'Countdown Opportunities & Strategies',
      icon: Clock,
    },
    {
      id: 'performance',
      labelAr: 'سجل الأداء وتحليل الخسائر',
      labelEn: 'Performance & Loss Ledger',
      icon: BarChart3,
    },
    {
      id: 'lab',
      labelAr: 'مختبر الفحص والتحقق',
      labelEn: 'Strategy Lab',
      icon: FlaskConical,
    },
    {
      id: 'adaptive_global',
      labelAr: 'التعلم المنضبط والتوثيق',
      labelEn: 'Adaptive Policy & Docs',
      icon: BrainCircuit,
    },
  ];

  const filteredSelectorCoins = useMemo(() => {
    const q = symbolSearch.trim().toUpperCase();
    const list = rankedCoins.length ? rankedCoins : results;
    if (!q) return list.slice(0, 30);
    return list.filter((r) => r.symbol.includes(q)).slice(0, 30);
  }, [rankedCoins, results, symbolSearch]);

  return (
    <div dir={isAr ? 'rtl' : 'ltr'} className="space-y-6">
      {researchOnly && (
        <section className="rounded-xl border border-cyan-400/20 bg-cyan-400/5 p-4 text-xs leading-6 text-cyan-100/80">
          {isAr
            ? 'وضع البحث الكمي: تُعرض المقاييس والفرضيات ونتائج الاختبارات لأغراض تعليمية وتحليلية فقط. لا تمثل مخرجات هذه الصفحة توصيات شراء أو بيع.'
            : 'Quant research mode: metrics, hypotheses and test results are shown for educational analysis only. This page does not provide buy or sell recommendations.'}
        </section>
      )}
      {/* Unified Header & Live KPI Strip */}
      <section className="bg-[#0B1220] border border-[#1B2942] rounded-xl p-5 sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-1.5 min-w-0">
            <div className="text-xs font-mono tracking-wider text-[#F0B90B]">
              SCALPINGDZ · QUANT INTELLIGENCE
            </div>
            <h1 className="text-xl sm:text-2xl font-bold text-white tracking-tight text-balance">
              {isAr
                ? 'استراتيجيات كمية مبسطة بفرص مرتبة حسب الأقرب للانفجار'
                : 'Simplified Quant Strategies Sorted by Nearest Breakout Countdown'}
            </h1>
            <p className="text-xs sm:text-sm text-slate-400 max-w-2xl leading-relaxed">
              {isAr
                ? 'التقط العملات في بدايتها عبر 4 استراتيجيات قوية واضحة دون تعقيد، مع عداد وقت متبقٍّ لكل عملة، سبب الانطلاق المقنع، وأهداف دخول وحماية دقيقة.'
                : 'Catch setups early with 4 simplified high-conviction strategies, live countdown timers sorted nearest-first, clear reasoning, and exact entry/invalidation plans.'}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => void fetchOverview(resolvedTargetSymbol || undefined)}
              disabled={loadingOverview}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-[#1B2942] bg-[#060A13] hover:border-[#324B75] text-xs font-medium text-slate-200 whitespace-nowrap"
            >
              <RefreshCw
                className={`w-3.5 h-3.5 ${loadingOverview ? 'animate-spin' : ''}`}
              />
              <span>{isAr ? 'تحديث البيانات' : 'Refresh Intel'}</span>
            </button>
            <button
              type="button"
              onClick={handleExportReport}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-[#1B2942] bg-[#060A13] hover:border-[#F0B90B]/50 text-xs font-medium text-slate-200 whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5 text-[#F0B90B]" />
              <span>{isAr ? 'تصدير JSON' : 'Export JSON'}</span>
            </button>
          </div>
        </div>

        {/* 4-Column Executive KPI Summary */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mt-5 pt-5 border-t border-[#152036]">
          <div>
            <div className="text-[11px] text-slate-400">
              {isAr ? 'أقرب عملة للانفجار الآن' : 'Nearest Setup Countdown'}
            </div>
            <div className="mt-1 text-lg font-bold font-mono tabular-nums text-[#F0B90B]">
              {nearestOpportunity
                ? `${nearestOpportunity.symbol} · ${formatCountdownClock(nearestOpportunity.liveSecLeft)}`
                : '—'}
            </div>
          </div>
          <div>
            <div className="text-[11px] text-slate-400">
              {isAr ? 'فرص مبكرة صالحة للدخول' : 'Qualified Active Setups'}
            </div>
            <div className="mt-1 text-lg font-bold font-mono tabular-nums text-sky-300">
              {visibleOpportunities.length}{' '}
              <span className="text-xs font-normal text-slate-400">
                {isAr ? 'عملة مرتبة زمنياً' : 'ranked pairs'}
              </span>
            </div>
          </div>
          <div>
            <div className="text-[11px] text-slate-400">
              {isAr ? 'الأداء التاريخي الموثق' : 'Verified Ledger Performance'}
            </div>
            <div className="mt-1 text-lg font-bold font-mono tabular-nums text-[#10B981]">
              {ledger.overallWinRatePct}%{' '}
              <span className="text-xs font-normal text-slate-400">
                PF {ledger.overallProfitFactor} · {ledger.resolvedRecords}{' '}
                {isAr ? 'مغلق' : 'closed'}
              </span>
            </div>
          </div>
          <div>
            <div className="text-[11px] text-slate-400">
              {isAr ? 'مختبر الفرضيات المعتمد' : 'Strategy Lab Verified'}
            </div>
            <div className="mt-1 text-lg font-bold font-mono tabular-nums text-white">
              {experiments.filter((e) => e.approvedForDeploy).length} /{' '}
              {experiments.length}
            </div>
          </div>
        </div>
      </section>

      {/* Clean 4-Tab Navigation */}
      <div
        role="tablist"
        aria-label={isAr ? 'أقسام الذكاء الكمي' : 'Quant Intelligence Sections'}
        className="flex flex-wrap items-center gap-1.5 p-1.5 bg-[#080D18] border border-[#1B2942] rounded-xl"
      >
        {tabs.map((tab) => {
          const Icon = tab.icon;
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setActiveTab(tab.id)}
              className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                active
                  ? 'bg-[#121D33] text-[#F0B90B] border border-[#243759]'
                  : 'text-slate-400 hover:text-white border border-transparent'
              }`}
            >
              <Icon className="w-3.5 h-3.5 shrink-0" />
              <span>{isAr ? tab.labelAr : tab.labelEn}</span>
            </button>
          );
        })}
      </div>

      {actionMsg && (
        <div
          className={`px-4 py-3 rounded-xl border text-xs flex items-center justify-between gap-3 ${
            actionMsg.ok
              ? 'border-[#10B981]/40 bg-[#10B981]/10 text-[#10B981]'
              : 'border-rose-500/40 bg-rose-500/10 text-rose-200'
          }`}
        >
          <span>{actionMsg.text}</span>
          <button
            type="button"
            onClick={() => setActionMsg(null)}
            className="text-xs underline shrink-0"
          >
            {isAr ? 'إغلاق' : 'Dismiss'}
          </button>
        </div>
      )}

      {/* ============================================================
          TAB 1: SIMPLIFIED STRONG STRATEGIES + LIVE COUNTDOWN GRID + 5Q CONVICTION CHECK
      ============================================================ */}
      {activeTab === 'countdown_strategies' && (
        <div className="space-y-6">
          {/* 4 Curated Strong Simplified Strategies Filter + Playbook Guide */}
          <section className="bg-[#0B1220] border border-[#1B2942] rounded-xl p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-bold text-white flex items-center gap-2">
                  <Compass className="w-4 h-4 text-[#F0B90B]" />
                  <span>
                    {isAr
                      ? 'الاستراتيجيات الأربع الأقوى والأكثر بساطة'
                      : '4 Simplified High-Conviction Strategies'}
                  </span>
                </h2>
                <p className="text-xs text-slate-400 mt-0.5">
                  {isAr
                    ? 'اختر أي استراتيجية لمعرفة سبب قوتها وشروط دخولها وتصفية العملات الأقرب للتنفيذ.'
                    : 'Select a strategy playbook to inspect why it works, entry criteria, and filter pairs sorted by nearest trigger.'}
                </p>
              </div>

              <div className="flex items-center gap-2">
                <input
                  type="text"
                  value={symbolSearch}
                  onChange={(e) => setSymbolSearch(e.target.value)}
                  placeholder={isAr ? 'بحث عن عملة...' : 'Search symbol...'}
                  className="w-36 px-3 py-1.5 rounded-lg bg-[#060A13] border border-[#1B2942] text-xs font-mono uppercase text-white focus:outline-hidden focus:border-[#F0B90B]"
                />
              </div>
            </div>

            {/* Segmented Strategy Playbook Selector */}
            <div className="flex flex-wrap items-center gap-1.5 p-1.5 bg-[#060A13] border border-[#152036] rounded-lg">
              <button
                type="button"
                onClick={() => setStrategyFilter('all')}
                className={`px-3 py-1.5 rounded-md text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                  strategyFilter === 'all'
                    ? 'bg-[#121D33] text-[#F0B90B]'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                {isAr
                  ? `الكل · الأقرب للانفجار (${allEarlyOpportunities.length})`
                  : `All · Nearest First (${allEarlyOpportunities.length})`}
              </button>
              {playbooks.map((pb) => (
                <button
                  key={pb.id}
                  type="button"
                  onClick={() => setStrategyFilter(pb.id)}
                  className={`px-3 py-1.5 rounded-md text-xs font-semibold transition-colors whitespace-nowrap shrink-0 font-sans ${
                    strategyFilter === pb.id
                      ? 'bg-[#121D33] text-white'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  {isAr ? pb.nameAr : pb.nameEn}{' '}
                  <span className="font-mono tabular-nums text-[#F0B90B]">
                    ({pb.matchingCount})
                  </span>
                </button>
              ))}
            </div>

            {/* Strategy Playbook Explanation Strip */}
            {activePlaybook ? (
              <div className="pt-4 border-t border-[#152036] grid grid-cols-1 md:grid-cols-3 gap-4 text-xs">
                <div className="space-y-1">
                  <div className="text-[11px] font-semibold text-[#F0B90B]">
                    {isAr ? 'لماذا تنجح هذه الاستراتيجية؟' : 'Why This Works'}
                  </div>
                  <p className="text-slate-200 leading-relaxed">
                    {isAr
                      ? activePlaybook.whyItWorksAr
                      : activePlaybook.whyItWorksEn}
                  </p>
                </div>
                <div className="space-y-1">
                  <div className="text-[11px] font-semibold text-[#10B981]">
                    {isAr ? 'متى تدخل ومتى تتجنب؟' : 'Entry & Protection Rules'}
                  </div>
                  <p className="text-slate-200 leading-relaxed">
                    {isAr ? activePlaybook.entryRuleAr : activePlaybook.entryRuleEn}
                  </p>
                  <p className="text-rose-300/90 leading-relaxed">
                    {isAr ? activePlaybook.avoidRuleAr : activePlaybook.avoidRuleEn}
                  </p>
                </div>
                <div className="space-y-1">
                  <div className="text-[11px] font-semibold text-sky-300">
                    {isAr ? 'النتيجة الموثقة والإطار المثالي' : 'Verified Ledger & Timeframe'}
                  </div>
                  <div className="font-mono tabular-nums text-sm font-bold text-white">
                    {activePlaybook.resolvedCount > 0
                      ? `${activePlaybook.winRatePct}% WR · PF ${activePlaybook.profitFactor} (${activePlaybook.resolvedCount})`
                      : isAr
                        ? 'مفعّلة بالمعايير المؤسسية'
                        : 'Baseline Institutional Active'}
                  </div>
                  <div className="text-slate-400 font-mono">
                    {isAr ? 'الإطار الأساسي:' : 'Primary TF:'}{' '}
                    {activePlaybook.idealTimeframe} ·{' '}
                    {isAr ? 'فرص متطابقة الآن:' : 'Live matches:'}{' '}
                    {activePlaybook.matchingCount}
                  </div>
                </div>
              </div>
            ) : (
              <div className="pt-4 border-t border-[#152036] grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 text-xs">
                {playbooks.map((pb) => (
                  <button
                    key={pb.id}
                    type="button"
                    onClick={() => setStrategyFilter(pb.id)}
                    className="text-start space-y-1 hover:bg-[#080F1D] p-2 -m-2 rounded-lg transition-colors"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-bold text-white">
                        {isAr ? pb.nameAr : pb.nameEn}
                      </span>
                      <span className="font-mono tabular-nums text-[#F0B90B] font-semibold">
                        {pb.matchingCount}
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-400 leading-relaxed">
                      {isAr ? pb.taglineAr : pb.taglineEn}
                    </p>
                    <div className="text-[11px] font-mono tabular-nums text-[#10B981]">
                      {pb.resolvedCount > 0
                        ? `${pb.winRatePct}% WR · PF ${pb.profitFactor}`
                        : `TF ${pb.idealTimeframe}`}
                    </div>
                  </button>
                ))}
              </div>
            )}
          </section>

          {/* Countdown-Sorted Opportunity Cards Grid */}
          <section className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 px-1">
              <div className="text-sm font-bold text-white">
                {isAr
                  ? 'العملات المرشحة للانفجار — مرتبة بالأقرب زمنياً'
                  : 'Breakout Candidates — Sorted by Earliest Countdown'}
              </div>
              <div className="text-xs text-slate-400 font-mono tabular-nums">
                {isAr
                  ? `${visibleOpportunities.length} فرصة · الأقرب وقتاً أولاً`
                  : `${visibleOpportunities.length} setups · shortest countdown first`}
              </div>
            </div>

            {visibleOpportunities.length === 0 ? (
              <div className="bg-[#0B1220] border border-[#1B2942] rounded-xl p-10 text-center space-y-3">
                <p className="text-sm text-slate-300">
                  {isAr
                    ? 'لا توجد عملات تستوفي شروط هذا الفلتر حالياً دون مخاطرة عالية أو مطاردة.'
                    : 'No pairs currently pass anti-chasing & risk filters for this strategy.'}
                </p>
                {strategyFilter !== 'all' && (
                  <button
                    type="button"
                    onClick={() => setStrategyFilter('all')}
                    className="px-4 py-2 rounded-lg bg-[#121D33] text-[#F0B90B] text-xs font-semibold"
                  >
                    {isAr ? 'عرض جميع الاستراتيجيات' : 'Show All Strategies'}
                  </button>
                )}
              </div>
            ) : (
              <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
                {visibleOpportunities.map((item, idx) => {
                  const isReadyNow = item.liveSecLeft <= 60;
                  const isSelected = item.symbol === resolvedTargetSymbol;
                  const verdict = verdictMeta(item.verdictAction);
                  const ep = item.entryPlan;

                  return (
                    <article
                      key={item.symbol}
                      className={`bg-[#0B1220] border rounded-xl p-5 flex flex-col justify-between gap-4 transition-colors ${
                        isSelected
                          ? 'border-[#F0B90B]/70'
                          : 'border-[#1B2942] hover:border-[#2C4268]'
                      }`}
                    >
                      {/* Row 1: Rank + Pair + Prominent Live Countdown Widget */}
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <div className="space-y-1 min-w-0">
                          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-400">
                            <span className="font-mono tabular-nums font-bold text-[#F0B90B]">
                              #{idx + 1}
                            </span>
                            <span aria-hidden="true">·</span>
                            <span className="font-medium text-sky-300">
                              {isAr ? item.strategyNameAr : item.strategyNameEn}
                            </span>
                            <span aria-hidden="true">·</span>
                            <span className="font-mono">{item.timeframe}</span>
                          </div>

                          <div className="flex items-baseline gap-3">
                            <h3 className="text-lg font-bold text-white tracking-tight">
                              {item.symbol}
                            </h3>
                            <span className="text-sm font-mono tabular-nums text-slate-200">
                              ${formatPrice(item.price)}
                            </span>
                            <span
                              className={`text-xs font-mono tabular-nums font-semibold ${
                                item.priceChangePercent >= 0
                                  ? 'text-[#10B981]'
                                  : 'text-rose-400'
                              }`}
                            >
                              {formatPct(item.priceChangePercent)}
                            </span>
                          </div>

                          <div className="text-[11px] text-slate-400 font-mono tabular-nums">
                            {isAr ? 'الاعتمادية' : 'Rel'} {item.reliabilityScore}% ·{' '}
                            {item.alignedStrategiesCount}/{item.totalStrategies}{' '}
                            {isAr ? 'محركات' : 'engines'} ·{' '}
                            {isAr ? 'سيولة' : 'Vol'} {formatCompactUsd(item.quoteVolume)}
                          </div>
                        </div>

                        {/* Clear Live Countdown Display */}
                        <div className="text-end shrink-0 min-w-[140px]">
                          <div className="text-[11px] text-slate-400">
                            {isReadyNow
                              ? isAr
                                ? 'نافذة الانطلاق مفتوحة الآن'
                                : 'Trigger Window Active'
                              : isAr
                                ? 'الوقت المتبقي للانطلاق'
                                : 'Est. Time to Trigger'}
                          </div>
                          <div
                            className={`text-2xl font-bold font-mono tabular-nums tracking-tight ${
                              isReadyNow
                                ? 'text-[#10B981]'
                                : item.liveSecLeft <= 180
                                  ? 'text-[#F0B90B]'
                                  : 'text-sky-300'
                            }`}
                          >
                            {formatCountdownClock(item.liveSecLeft)}
                          </div>
                          <div className="mt-1.5 h-1.5 w-full bg-[#152036] rounded-full overflow-hidden">
                            <div
                              className={`h-full transition-transform ${
                                isReadyNow
                                  ? 'bg-[#10B981]'
                                  : item.liveSecLeft <= 180
                                    ? 'bg-[#F0B90B]'
                                    : 'bg-sky-400'
                              }`}
                              style={{ width: `${item.readinessPct}%` }}
                            />
                          </div>
                          <div className="mt-1 text-[10px] font-mono tabular-nums text-slate-400">
                            {isAr ? 'جاهزية' : 'Readiness'} {item.readinessPct}% ·{' '}
                            {isAr ? 'شمعة' : 'Bar'}{' '}
                            {formatCountdownClock(item.candleSecLeft)}
                          </div>
                        </div>
                      </div>

                      {/* Row 2: Convincing Reason & Verification Proof */}
                      <div className="pt-3 border-t border-[#152036] space-y-2">
                        <div className="text-xs font-semibold text-white leading-relaxed">
                          {isAr ? 'السبب المقنع الآن: ' : 'Why Now: '}
                          <span className="font-normal text-slate-200">
                            {isAr ? item.triggerReasonAr : item.triggerReasonEn}
                          </span>
                        </div>
                        <ul className="space-y-1 text-[11px] text-slate-300 leading-relaxed list-disc ps-4">
                          {(isAr ? item.convincingProofAr : item.convincingProofEn).map(
                            (pt, i) => (
                              <li key={i}>{pt}</li>
                            )
                          )}
                        </ul>
                      </div>

                      {/* Row 3: Exact Simplified Entry, Protection & Targets */}
                      <div className="pt-3 border-t border-[#152036] grid grid-cols-2 sm:grid-cols-5 gap-3 text-xs font-mono tabular-nums">
                        <div>
                          <div className="text-[10px] font-sans text-slate-400">
                            {isAr ? 'الدخول المثالي' : 'Optimal Entry'}
                          </div>
                          <div className="font-bold text-white mt-0.5">
                            ${formatPrice(ep.optimalEntry)}
                          </div>
                          <div className="text-[10px] text-slate-400">
                            {ep.distanceToEntryPct >= 0 ? '+' : ''}
                            {ep.distanceToEntryPct}%
                          </div>
                        </div>
                        <div>
                          <div className="text-[10px] font-sans text-slate-400">
                            {isAr ? 'نقطة الإبطال' : 'Invalidation'}
                          </div>
                          <div className="font-bold text-rose-400 mt-0.5">
                            ${formatPrice(ep.invalidation)}
                          </div>
                          <div className="text-[10px] text-rose-400/80">
                            -{ep.riskPct}%
                          </div>
                        </div>
                        <div>
                          <div className="text-[10px] font-sans text-slate-400">
                            {isAr ? 'الهدف 1' : 'Target 1'}
                          </div>
                          <div className="font-bold text-[#10B981] mt-0.5">
                            ${formatPrice(ep.tp1)}
                          </div>
                          <div className="text-[10px] text-[#10B981]/80">
                            +{ep.tp1Pct}%
                          </div>
                        </div>
                        <div>
                          <div className="text-[10px] font-sans text-slate-400">
                            {isAr ? 'الهدف 2 / 3' : 'TP2 / TP3'}
                          </div>
                          <div className="font-bold text-[#10B981] mt-0.5">
                            ${formatPrice(ep.tp2)}
                          </div>
                          <div className="text-[10px] text-slate-400">
                            TP3 +{ep.tp3Pct}%
                          </div>
                        </div>
                        <div>
                          <div className="text-[10px] font-sans text-slate-400">
                            {isAr ? 'العائد والقرار' : 'R:R & Action'}
                          </div>
                          <div className="font-bold text-[#F0B90B] mt-0.5">
                            1:{ep.riskRewardRatio}
                          </div>
                          <div className={`text-[10px] font-sans font-semibold ${verdict.cls}`}>
                            {verdict.text}
                          </div>
                        </div>
                      </div>

                      {/* Row 4: Clean Footer Actions */}
                      <div className="pt-3 border-t border-[#152036] flex flex-wrap items-center justify-between gap-2">
                        <span className="text-[11px] font-mono tabular-nums text-slate-400">
                          {isAr ? 'النطاق الآمن:' : 'Zone:'} $
                          {formatPrice(ep.entryZoneLow)} – $
                          {formatPrice(ep.entryZoneHigh)}
                        </span>

                        <div className="flex flex-wrap items-center gap-2">
                          <button
                            type="button"
                            onClick={() => onOpenChart(item.symbol, item.timeframe)}
                            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-[#1B2942] bg-[#060A13] hover:border-sky-400/60 text-xs text-slate-200 whitespace-nowrap"
                          >
                            <LineChart className="w-3.5 h-3.5 text-sky-400" />
                            <span>{isAr ? 'الشارت' : 'Chart'}</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => handleSelectAndInspect(item.symbol)}
                            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-[#1B2942] bg-[#060A13] hover:border-[#F0B90B] text-xs font-semibold text-[#F0B90B] whitespace-nowrap"
                          >
                            <span>{isAr ? 'فحص مقنع (5Q)' : '5Q Check'}</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => onInspectSignal(item.symbol)}
                            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#F0B90B] hover:bg-[#e5ae06] text-[#060A13] text-xs font-bold whitespace-nowrap"
                          >
                            <Target className="w-3.5 h-3.5" />
                            <span>{isAr ? 'تفاصيل الدخول' : 'Trade Plan'}</span>
                          </button>
                        </div>
                      </div>
                    </article>
                  );
                })}
              </div>
            )}
          </section>

          {/* Persuasive Deep Inspection Panel (5-Question Engine) */}
          <section
            ref={inspectionRef}
            className="bg-[#0B1220] border border-[#1B2942] rounded-xl p-5 space-y-5"
          >
            <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-[#152036]">
              <div>
                <h2 className="text-base font-bold text-white">
                  {isAr
                    ? 'الفحص الأمثل المقنع (الأسئلة الخمسة قبل الدخول)'
                    : 'Conviction Inspection — 5 Core Pre-Trade Questions'}
                </h2>
                <p className="text-xs text-slate-400 mt-0.5">
                  {isAr
                    ? 'تأكد من مبررات العملة والتوقيت والمخاطر وأفضل بديل متاح ودرس الصفقات السابقة قبل الضغط على شراء.'
                    : 'Verify asset conviction, timing window, invalidation risk, stronger peer check, and historical feedback before entering.'}
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <select
                  value={resolvedTargetSymbol}
                  onChange={(e) => setSelectedSymbol(e.target.value)}
                  className="px-3 py-1.5 rounded-lg bg-[#060A13] border border-[#1B2942] text-xs font-mono text-white focus:outline-hidden focus:border-[#F0B90B]"
                >
                  {filteredSelectorCoins.map((c) => (
                    <option key={c.symbol} value={c.symbol}>
                      {c.symbol} · {c.reliabilityScore ?? c.totalScore}%
                    </option>
                  ))}
                  {filteredSelectorCoins.length === 0 && (
                    <option value="">
                      {isAr ? 'قم بتشغيل فحص أولاً' : 'Run a scan first'}
                    </option>
                  )}
                </select>
                {activeFiveQ && (
                  <>
                    <button
                      type="button"
                      onClick={() =>
                        onOpenChart(activeFiveQ.symbol, activeFiveQ.timeframe)
                      }
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#1B2942] bg-[#060A13] hover:border-sky-400/60 text-xs text-slate-200 whitespace-nowrap"
                    >
                      <LineChart className="w-3.5 h-3.5 text-sky-400" />
                      <span>{isAr ? 'فتح الشارت' : 'Open Chart'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => onInspectSignal(activeFiveQ.symbol)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#F0B90B] hover:bg-[#e5ae06] text-[#060A13] text-xs font-bold whitespace-nowrap"
                    >
                      <Target className="w-3.5 h-3.5" />
                      <span>{isAr ? 'فتح بطاقة التنفيذ' : 'Execution Card'}</span>
                    </button>
                  </>
                )}
              </div>
            </div>

            {!activeFiveQ ? (
              <div className="py-8 text-center text-xs text-slate-400">
                {isAr
                  ? 'لا توجد بيانات فحص نشطة بعد — شغّل الفحص الآن لتفعيل الفحص التفصيلي.'
                  : 'No live scan data loaded yet — start a scan to inspect a pair.'}
              </div>
            ) : (
              <div className="space-y-5">
                {/* Summary Bar (Unboxed metadata with tabular figures) */}
                <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-[#152036]">
                  <div className="flex flex-wrap items-center gap-3 text-xs font-mono tabular-nums">
                    <span className="text-base font-bold text-white">
                      {activeFiveQ.symbol}
                    </span>
                    <span className="text-slate-500">·</span>
                    <span className="text-slate-200">
                      ${formatPrice(activeFiveQ.price)}
                    </span>
                    <span className="text-slate-500">·</span>
                    <span className="text-slate-300">{activeFiveQ.timeframe}</span>
                    <span className="text-slate-500">·</span>
                    <span className="text-[#F0B90B] font-semibold">
                      {isAr ? 'التقييم' : 'Score'} {activeFiveQ.score}/100
                    </span>
                    <span className="text-slate-500">·</span>
                    <span className="text-[#10B981] font-semibold">
                      {isAr ? 'الاعتمادية' : 'Reliability'}{' '}
                      {activeFiveQ.reliabilityScore}%
                    </span>
                    {activeOpportunityEntry && (
                      <>
                        <span className="text-slate-500">·</span>
                        <span className="text-sky-300 font-sans font-semibold">
                          {isAr
                            ? activeOpportunityEntry.strategyNameAr
                            : activeOpportunityEntry.strategyNameEn}
                        </span>
                      </>
                    )}
                  </div>

                  <span
                    className={`text-xs font-bold ${
                      verdictMeta(activeFiveQ.verdictAction).cls
                    }`}
                  >
                    {verdictMeta(activeFiveQ.verdictAction).text}
                  </span>
                </div>

                {/* Clean 2-Column 5Q Layout using Hairline Dividers (No Nested Cards) */}
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                  {/* Q1 */}
                  <div className="space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <h3 className="text-sm font-bold text-white">
                        {isAr
                          ? '01. لماذا اختار هذه العملة؟'
                          : '01. Why Choose This Coin?'}
                      </h3>
                      <span className="text-xs font-mono tabular-nums text-[#10B981] font-semibold">
                        {activeFiveQ.q1WhyCoin.alignedStrategiesCount}/
                        {activeFiveQ.q1WhyCoin.totalStrategies}
                      </span>
                    </div>
                    <div className="text-xs font-semibold text-sky-300">
                      {isAr
                        ? activeFiveQ.q1WhyCoin.headlineAr
                        : activeFiveQ.q1WhyCoin.headlineEn}
                    </div>
                    <ul className="space-y-1.5 text-xs text-slate-300 leading-relaxed list-disc ps-4">
                      {(isAr
                        ? activeFiveQ.q1WhyCoin.pointsAr
                        : activeFiveQ.q1WhyCoin.pointsEn
                      ).map((pt, i) => (
                        <li key={i}>{pt}</li>
                      ))}
                    </ul>
                  </div>

                  {/* Q2 */}
                  <div className="space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <h3 className="text-sm font-bold text-white">
                        {isAr
                          ? '02. لماذا اختار هذا التوقيت؟'
                          : '02. Why This Exact Timing?'}
                      </h3>
                      <span className="text-xs font-mono tabular-nums text-[#F0B90B]">
                        {isAr
                          ? activeFiveQ.q2WhyTiming.remainingCandleTextAr
                          : activeFiveQ.q2WhyTiming.remainingCandleTextEn}
                      </span>
                    </div>
                    <div className="text-xs font-semibold text-[#F0B90B]">
                      {isAr
                        ? activeFiveQ.q2WhyTiming.headlineAr
                        : activeFiveQ.q2WhyTiming.headlineEn}
                    </div>
                    <ul className="space-y-1.5 text-xs text-slate-300 leading-relaxed list-disc ps-4">
                      {(isAr
                        ? activeFiveQ.q2WhyTiming.pointsAr
                        : activeFiveQ.q2WhyTiming.pointsEn
                      ).map((pt, i) => (
                        <li key={i}>{pt}</li>
                      ))}
                    </ul>
                  </div>

                  {/* Q3 */}
                  <div className="pt-4 border-t border-[#152036] space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <h3 className="text-sm font-bold text-white">
                        {isAr
                          ? '03. ما العوامل التي قد تُفشل الصفقة؟'
                          : '03. What Factors Could Invalidate It?'}
                      </h3>
                      <span className="text-xs font-mono tabular-nums text-rose-400">
                        {activeFiveQ.q3FailureRisks.invalidationDistPct}%
                      </span>
                    </div>
                    <div className="text-xs font-semibold text-rose-300">
                      {isAr
                        ? activeFiveQ.q3FailureRisks.headlineAr
                        : activeFiveQ.q3FailureRisks.headlineEn}
                    </div>
                    <ul className="space-y-1.5 text-xs text-slate-300 leading-relaxed list-disc ps-4">
                      {(isAr
                        ? activeFiveQ.q3FailureRisks.risksAr
                        : activeFiveQ.q3FailureRisks.risksEn
                      ).map((r, i) => (
                        <li key={i}>{r}</li>
                      ))}
                    </ul>
                  </div>

                  {/* Q4 */}
                  <div className="pt-4 border-t border-[#152036] space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <h3 className="text-sm font-bold text-white">
                        {isAr
                          ? '04. هل توجد فرصة أفضل منها الآن؟'
                          : '04. Is There a Stronger Peer Right Now?'}
                      </h3>
                      <span className="text-xs font-mono tabular-nums text-slate-400">
                        #{activeFiveQ.q4BetterAlternative.currentRank} /{' '}
                        {activeFiveQ.q4BetterAlternative.totalCandidates}
                      </span>
                    </div>
                    <div
                      className={`text-xs font-semibold ${
                        activeFiveQ.q4BetterAlternative.hasBetter
                          ? 'text-amber-300'
                          : 'text-[#10B981]'
                      }`}
                    >
                      {isAr
                        ? activeFiveQ.q4BetterAlternative.headlineAr
                        : activeFiveQ.q4BetterAlternative.headlineEn}
                    </div>
                    <ul className="space-y-1.5 text-xs text-slate-300 leading-relaxed list-disc ps-4">
                      {(isAr
                        ? activeFiveQ.q4BetterAlternative.comparisonPointsAr
                        : activeFiveQ.q4BetterAlternative.comparisonPointsEn
                      ).map((pt, i) => (
                        <li key={i}>{pt}</li>
                      ))}
                    </ul>
                    {activeFiveQ.q4BetterAlternative.hasBetter &&
                      activeFiveQ.q4BetterAlternative.betterSymbol && (
                        <button
                          type="button"
                          onClick={() =>
                            setSelectedSymbol(
                              activeFiveQ.q4BetterAlternative.betterSymbol!
                            )
                          }
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-amber-500/40 bg-amber-500/10 text-amber-200 hover:bg-amber-500/20 text-xs font-semibold"
                        >
                          <ArrowUpRight className="w-3.5 h-3.5" />
                          <span>
                            {isAr
                              ? `فحص الفرصة المتفوقة (${activeFiveQ.q4BetterAlternative.betterSymbol})`
                              : `Switch to ${activeFiveQ.q4BetterAlternative.betterSymbol}`}
                          </span>
                        </button>
                      )}
                  </div>
                </div>

                {/* Q5 Full Width */}
                <div className="pt-4 border-t border-[#152036] space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="text-sm font-bold text-white">
                      {isAr
                        ? '05. ماذا تعلّم النظام من صفقاته السابقة؟'
                        : '05. What Did the System Learn From Past Trades?'}
                    </h3>
                    <span className="text-xs font-mono tabular-nums text-sky-300">
                      {activeFiveQ.q5LearnedFromPast.strategySampleCount}{' '}
                      {isAr ? 'صفقات مغلقة' : 'closed'} ·{' '}
                      {activeFiveQ.q5LearnedFromPast.strategyWinRatePct}% WR
                    </span>
                  </div>
                  <div className="text-xs font-semibold text-emerald-300">
                    {isAr
                      ? activeFiveQ.q5LearnedFromPast.headlineAr
                      : activeFiveQ.q5LearnedFromPast.headlineEn}
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-1">
                    <ul className="space-y-1 text-xs text-slate-300 list-disc ps-4">
                      {(isAr
                        ? activeFiveQ.q5LearnedFromPast.lessonsAr
                        : activeFiveQ.q5LearnedFromPast.lessonsEn
                      ).map((l, i) => (
                        <li key={i}>{l}</li>
                      ))}
                    </ul>
                    <div className="text-xs text-slate-400 flex items-center gap-2 border-t md:border-t-0 md:border-s border-[#152036] pt-2 md:pt-0 md:ps-4">
                      <BrainCircuit className="w-4 h-4 text-[#F0B90B] shrink-0" />
                      <span>
                        {isAr
                          ? activeFiveQ.q5LearnedFromPast.adaptiveAdjustmentAr
                          : activeFiveQ.q5LearnedFromPast.adaptiveAdjustmentEn}
                      </span>
                    </div>
                  </div>
                </div>
              </div>
            )}
          </section>
        </div>
      )}

      {/* ============================================================
          TAB 2: UNIFIED PERFORMANCE LEDGER & FAILURE MATRIX
      ============================================================ */}
      {activeTab === 'performance' && (
        <div className="space-y-6">
          <section className="bg-[#0B1220] border border-[#1B2942] rounded-xl p-5 space-y-4">
            <div>
              <h2 className="text-base font-bold text-white flex items-center gap-2">
                <Activity className="w-4 h-4 text-[#10B981]" />
                <span>
                  {isAr
                    ? 'السجل الإحصائي الموحد لجميع الاستراتيجيات'
                    : 'Unified Cross-Strategy Performance Ledger'}
                </span>
              </h2>
              <p className="text-xs text-slate-400 mt-0.5">
                {isAr ? ledger.dataCoverageNoteAr : ledger.dataCoverageNoteEn}
              </p>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead>
                  <tr className="border-b border-[#1B2942] text-slate-400">
                    <th className="py-2.5 px-2 text-start font-medium">
                      {isAr ? 'الاستراتيجية' : 'Strategy Engine'}
                    </th>
                    <th className="py-2.5 px-2 text-end font-medium">
                      {isAr ? 'مغلق / نشط' : 'Closed / Act'}
                    </th>
                    <th className="py-2.5 px-2 text-end font-medium">
                      {isAr ? 'نسبة النجاح (95% CI)' : 'Win Rate (95% CI)'}
                    </th>
                    <th className="py-2.5 px-2 text-end font-medium">PF</th>
                    <th className="py-2.5 px-2 text-end font-medium">
                      {isAr ? 'العائد المتوقع' : 'Expectancy'}
                    </th>
                    <th className="py-2.5 px-2 text-end font-medium">
                      {isAr ? 'متوسط المدة' : 'Avg Hold'}
                    </th>
                    <th className="py-2.5 px-2 text-start font-medium">
                      {isAr ? 'الدرس الإحصائي' : 'Empirical Lesson'}
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#152036] font-mono tabular-nums">
                  {ledger.strategies.map((st) => {
                    const statusCls =
                      st.healthStatus === 'strong'
                        ? 'text-[#10B981]'
                        : st.healthStatus === 'underperforming'
                          ? 'text-rose-400'
                          : st.healthStatus === 'balanced'
                            ? 'text-sky-300'
                            : 'text-slate-400';
                    return (
                      <tr key={st.strategyKey} className="hover:bg-[#0F182B]">
                        <td className="py-2.5 px-2 font-sans font-semibold text-white">
                          <div>{isAr ? st.labelAr : st.labelEn}</div>
                          <div className="text-[11px] font-mono text-slate-500">
                            {st.strategyKey} · Best TF: {st.bestTimeframe}
                          </div>
                        </td>
                        <td className="py-2.5 px-2 text-end text-slate-300">
                          {st.resolvedCount} / {st.activeCount}
                        </td>
                        <td className={`py-2.5 px-2 text-end font-semibold ${statusCls}`}>
                          {st.winRatePct}%{' '}
                          <span className="text-[10px] text-slate-500 font-normal">
                            ({st.ciLow95Pct}–{st.ciHigh95Pct}%)
                          </span>
                        </td>
                        <td className="py-2.5 px-2 text-end text-slate-200">
                          {st.profitFactor}
                        </td>
                        <td
                          className={`py-2.5 px-2 text-end ${
                            st.expectancyPct >= 0
                              ? 'text-[#10B981]'
                              : 'text-rose-400'
                          }`}
                        >
                          {st.expectancyPct >= 0 ? '+' : ''}
                          {st.expectancyPct}%
                        </td>
                        <td className="py-2.5 px-2 text-end text-slate-400">
                          {st.avgHoldMinutes}m
                        </td>
                        <td className="py-2.5 px-2 font-sans text-[11px] text-slate-300 max-w-xs">
                          {isAr ? st.lessonAr : st.lessonEn}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </section>

          <section className="bg-[#0B1220] border border-[#1B2942] rounded-xl p-5 space-y-3">
            <h3 className="text-sm font-bold text-white">
              {isAr
                ? 'تحليل أسباب فشل الصفقات السابقة والإجراء الوقائي'
                : 'Historical Failure Root-Cause Matrix & Mitigations'}
            </h3>
            {ledger.failurePatterns.length === 0 ? (
              <p className="text-xs text-slate-400">
                {isAr
                  ? 'لا توجد خسائر مسجلة في السجل حتى الآن — سيظهر تحليل أسباب الفشل تلقائياً عند تسجيل صفقات خاسرة.'
                  : 'No closed losses logged yet — root-cause clustering activates automatically when losing setups close.'}
              </p>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {ledger.failurePatterns.map((fp) => (
                  <div
                    key={fp.key}
                    className="pt-3 border-t border-[#152036] space-y-1.5"
                  >
                    <div className="flex items-center justify-between text-xs font-semibold">
                      <span className="text-rose-300">
                        {isAr ? fp.labelAr : fp.labelEn}
                      </span>
                      <span className="font-mono tabular-nums text-slate-400">
                        {fp.count} ({fp.sharePct}%)
                      </span>
                    </div>
                    <div className="text-xs text-emerald-300">
                      {isAr ? `الوقاية: ${fp.mitigationAr}` : `Mitigation: ${fp.mitigationEn}`}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      )}

      {/* ============================================================
          TAB 3: STRATEGY LAB (BASELINE VS CANDIDATE)
      ============================================================ */}
      {activeTab === 'lab' && (
        <div className="space-y-6">
          <section className="bg-[#0B1220] border border-[#1B2942] rounded-xl p-5 space-y-4">
            <div>
              <h2 className="text-base font-bold text-white flex items-center gap-2">
                <FlaskConical className="w-4 h-4 text-[#F0B90B]" />
                <span>
                  {isAr
                    ? 'مختبر الاستراتيجيات: اختبار كل تحسين قبل اعتماده'
                    : 'Strategy Lab — Controlled Hypothesis Verification'}
                </span>
              </h2>
              <p className="text-xs text-slate-400 mt-0.5">
                {isAr
                  ? 'يقارن المختبر الإعداد الأساسي بالفرضية المرشحة على شموع Binance التاريخية المغلقة، ولا يعتمد أي تحسين إلا إذا حقق تفوقاً حقيقياً خارج العينة (OOS).'
                  : 'Tests candidate hypotheses against Baseline on closed Binance candles and rejects any rule failing Out-of-Sample stability & drawdown gates.'}
              </p>
            </div>

            {readOnly ? (
              <div className="p-3.5 rounded-lg border border-[#152036] bg-[#060A13] text-xs text-slate-300">
                {isAr
                  ? 'وضع القراءة فقط للأعضاء: تُعرض نتائج مختبر الاستراتيجيات وبوابة الاعتماد الموثقة أدناه.'
                  : 'Member read-only view: Showing verified Strategy Lab experiments and safety-gate outcomes below.'}
              </div>
            ) : (
              <form
                onSubmit={handleRunLab}
                className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs"
              >
              <label className="space-y-1">
                <span className="text-slate-400 block">
                  {isAr ? 'العملة' : 'Symbol'}
                </span>
                <select
                  value={labSymbol}
                  onChange={(e) => setLabSymbol(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg bg-[#060A13] border border-[#1B2942] text-white font-mono"
                >
                  {availableSymbols.map((s) => (
                    <option key={s} value={s}>
                      {s}
                    </option>
                  ))}
                </select>
              </label>

              <label className="space-y-1">
                <span className="text-slate-400 block">
                  {isAr ? 'الإطار الزمني' : 'Timeframe'}
                </span>
                <select
                  value={labTimeframe}
                  onChange={(e) => setLabTimeframe(e.target.value as Timeframe)}
                  className="w-full px-3 py-2 rounded-lg bg-[#060A13] border border-[#1B2942] text-white font-mono"
                >
                  {(['5m', '15m', '1h', '4h'] as Timeframe[]).map((tf) => (
                    <option key={tf} value={tf}>
                      {tf}
                    </option>
                  ))}
                </select>
              </label>

              <label className="space-y-1">
                <span className="text-slate-400 block">
                  {isAr ? 'الاستراتيجية' : 'Strategy'}
                </span>
                <select
                  value={labStrategy}
                  onChange={(e) =>
                    setLabStrategy(e.target.value as BacktestStrategyId)
                  }
                  className="w-full px-3 py-2 rounded-lg bg-[#060A13] border border-[#1B2942] text-white"
                >
                  <option value="preExplosion">Pre-Explosion Institutional</option>
                  <option value="scalpingExplosion">Scalping Explosion</option>
                  <option value="earlyDetection">Early Detection</option>
                  <option value="preBreakout">Pre-Breakout</option>
                  <option value="scalping">Scalping</option>
                  <option value="momentum">Momentum</option>
                  <option value="breakout">Breakout</option>
                </select>
              </label>

              <label className="space-y-1">
                <span className="text-slate-400 block">
                  {isAr ? 'اسم الفرضية' : 'Hypothesis Name'}
                </span>
                <input
                  type="text"
                  value={labHypothesis}
                  onChange={(e) => setLabHypothesis(e.target.value)}
                  placeholder={
                    isAr ? 'مثال: رفع فلتر الدخول إلى 76' : 'e.g. Strict Score >= 76'
                  }
                  className="w-full px-3 py-2 rounded-lg bg-[#060A13] border border-[#1B2942] text-white"
                />
              </label>

              <label className="space-y-1">
                <span className="text-slate-400 block">
                  {isAr ? 'حد الأساس (Baseline)' : 'Baseline Min Score'}
                </span>
                <input
                  type="number"
                  min={45}
                  max={92}
                  value={labBaselineScore}
                  onChange={(e) => setLabBaselineScore(Number(e.target.value))}
                  className="w-full px-3 py-2 rounded-lg bg-[#060A13] border border-[#1B2942] text-white font-mono"
                />
              </label>

              <label className="space-y-1">
                <span className="text-slate-400 block">
                  {isAr ? 'حد المرشح (Candidate)' : 'Candidate Min Score'}
                </span>
                <input
                  type="number"
                  min={45}
                  max={95}
                  value={labCandidateScore}
                  onChange={(e) => setLabCandidateScore(Number(e.target.value))}
                  className="w-full px-3 py-2 rounded-lg bg-[#060A13] border border-[#1B2942] text-white font-mono"
                />
              </label>

              <label className="space-y-1">
                <span className="text-slate-400 block">
                  {isAr ? 'شموع الاحتفاظ' : 'Holding Bars'}
                </span>
                <input
                  type="number"
                  min={2}
                  max={48}
                  value={labHoldingBars}
                  onChange={(e) => setLabHoldingBars(Number(e.target.value))}
                  className="w-full px-3 py-2 rounded-lg bg-[#060A13] border border-[#1B2942] text-white font-mono"
                />
              </label>

              <div className="grid grid-cols-2 gap-2">
                <label className="space-y-1">
                  <span className="text-slate-400 block">SL %</span>
                  <input
                    type="text"
                    value={labSlPct}
                    onChange={(e) => setLabSlPct(e.target.value)}
                    className="w-full px-2.5 py-2 rounded-lg bg-[#060A13] border border-[#1B2942] text-white font-mono"
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-slate-400 block">TP %</span>
                  <input
                    type="text"
                    value={labTpPct}
                    onChange={(e) => setLabTpPct(e.target.value)}
                    className="w-full px-2.5 py-2 rounded-lg bg-[#060A13] border border-[#1B2942] text-white font-mono"
                  />
                </label>
              </div>

              <div className="sm:col-span-2 lg:col-span-4 flex justify-end pt-1">
                <button
                  type="submit"
                  disabled={labRunning}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#F0B90B] hover:bg-[#e5ae06] text-[#060A13] font-bold text-xs whitespace-nowrap disabled:opacity-60"
                >
                  <Play className="w-3.5 h-3.5 fill-current" />
                  <span>
                    {labRunning
                      ? isAr
                        ? 'جاري تشغيل الاختبار التاريخي...'
                        : 'Running Controlled Test...'
                      : isAr
                        ? 'تشغيل اختبار المختبر'
                        : 'Run Lab Experiment'}
                  </span>
                </button>
              </div>
              </form>
            )}
          </section>

          <section className="bg-[#0B1220] border border-[#1B2942] rounded-xl p-5 space-y-3">
            <h3 className="text-sm font-bold text-white">
              {isAr ? 'سجل تجارب المختبر وبوابة الاعتماد' : 'Lab Experiments & Approval Gate'}
            </h3>
            {experiments.length === 0 ? (
              <p className="text-xs text-slate-400">
                {isAr
                  ? 'لم تُشغّل أي تجربة في المختبر بعد — اختر زوجاً وفرضية أعلاه للتحقق منها قبل الاعتماد.'
                  : 'No Strategy Lab experiments recorded yet — configure and run a test above.'}
              </p>
            ) : (
              <div className="divide-y divide-[#152036]">
                {experiments.map((exp) => (
                  <div key={exp.id} className="py-4 first:pt-1 last:pb-1 space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="text-xs font-bold text-white">
                        {exp.hypothesisName}{' '}
                        <span className="font-mono text-slate-400 font-normal">
                          · {exp.symbol} · {exp.timeframe} · {exp.strategy}
                        </span>
                      </div>
                      <span
                        className={`text-xs font-semibold ${
                          exp.approvedForDeploy ? 'text-[#10B981]' : 'text-rose-400'
                        }`}
                      >
                        {exp.approvedForDeploy
                          ? isAr
                            ? 'معتمد للنشر'
                            : 'APPROVED FOR DEPLOY'
                          : isAr
                            ? 'مرفوض من بوابة الأمان'
                            : 'REJECTED BY SAFETY GATE'}
                      </span>
                    </div>

                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs font-mono tabular-nums">
                      <div>
                        <div className="text-[10px] text-slate-500">Win Rate Δ</div>
                        <div
                          className={
                            exp.winRateDeltaPct >= 0 ? 'text-[#10B981]' : 'text-rose-400'
                          }
                        >
                          {exp.baselineSummary.winRateAfterFeesPct}% →{' '}
                          {exp.candidateSummary.winRateAfterFeesPct}% (
                          {exp.winRateDeltaPct >= 0 ? '+' : ''}
                          {exp.winRateDeltaPct}%)
                        </div>
                      </div>
                      <div>
                        <div className="text-[10px] text-slate-500">Profit Factor Δ</div>
                        <div className="text-slate-200">
                          {exp.baselineSummary.profitFactor} →{' '}
                          {exp.candidateSummary.profitFactor}
                        </div>
                      </div>
                      <div>
                        <div className="text-[10px] text-slate-500">Expectancy Δ</div>
                        <div
                          className={
                            exp.expectancyDeltaPct >= 0
                              ? 'text-[#10B981]'
                              : 'text-rose-400'
                          }
                        >
                          {exp.baselineSummary.expectancyPct}% →{' '}
                          {exp.candidateSummary.expectancyPct}%
                        </div>
                      </div>
                      <div>
                        <div className="text-[10px] text-slate-500">OOS WR / MaxDD</div>
                        <div className="text-sky-300">
                          {exp.candidateSummary.outOfSampleWinRatePct}% OOS · DD{' '}
                          {exp.candidateSummary.maxDrawdownPct}%
                        </div>
                      </div>
                    </div>

                    <div className="text-[11px] text-slate-300">
                      {isAr ? exp.gateReasonAr : exp.gateReasonEn}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      )}

      {/* ============================================================
          TAB 4: BOUNDED ADAPTIVE INTELLIGENCE + GLOBAL GOVERNANCE DOCS
      ============================================================ */}
      {activeTab === 'adaptive_global' && (
        <div className="space-y-6">
          <section className="bg-[#0B1220] border border-[#1B2942] rounded-xl p-5 space-y-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h2 className="text-base font-bold text-white flex items-center gap-2">
                  <Sliders className="w-4 h-4 text-[#F0B90B]" />
                  <span>
                    {isAr
                      ? 'الذكاء التكيفي المنضبط'
                      : 'Bounded Supervised Adaptive Intelligence'}
                  </span>
                </h2>
                <p className="text-xs text-slate-400 mt-0.5">
                  {isAr
                    ? 'تعديل الأوزان وحد الدخول بصورة منضبطة ومقيّدة بحدود أمان صارمة مع إمكانية الاستعادة الفورية للوضع المرجعي.'
                    : 'Applies bounded parameter nudges strictly gated by closed sample thresholds with one-click baseline rollback.'}
                </p>
              </div>

              {!readOnly && (
                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <button
                    type="button"
                    disabled={adaptiveBusy}
                    onClick={handleApplyAdaptive}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#10B981] hover:bg-[#0ea572] text-[#060A13] font-bold text-xs whitespace-nowrap disabled:opacity-60"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    <span>
                      {isAr ? 'اعتماد التوصيات المنضبطة' : 'Apply Bounded Updates'}
                    </span>
                  </button>
                  <button
                    type="button"
                    disabled={adaptiveBusy}
                    onClick={handleResetAdaptive}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-[#1B2942] bg-[#060A13] hover:border-rose-400/60 text-slate-200 text-xs font-semibold whitespace-nowrap disabled:opacity-60"
                  >
                    <RotateCcw className="w-3.5 h-3.5 text-rose-400" />
                    <span>{isAr ? 'استعادة المرجع الافتراضي' : 'Reset to Baseline'}</span>
                  </button>
                </div>
              )}
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead>
                  <tr className="border-b border-[#1B2942] text-slate-400">
                    <th className="py-2.5 px-2 text-start font-medium">
                      {isAr ? 'المعامل' : 'Parameter'}
                    </th>
                    <th className="py-2.5 px-2 text-end font-medium">
                      {isAr ? 'المرجع' : 'Baseline'}
                    </th>
                    <th className="py-2.5 px-2 text-end font-medium">
                      {isAr ? 'المطبق حالياً' : 'Applied'}
                    </th>
                    <th className="py-2.5 px-2 text-end font-medium">
                      {isAr ? 'التوصية' : 'Recommended'}
                    </th>
                    <th className="py-2.5 px-2 text-end font-medium">
                      {isAr ? 'الحدود' : 'Bounds'}
                    </th>
                    <th className="py-2.5 px-2 text-start font-medium">
                      {isAr ? 'التبرير الكمي' : 'Evidence Rationale'}
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#152036] font-mono tabular-nums">
                  {adaptiveState.adjustments.map((adj) => (
                    <tr key={adj.id} className="hover:bg-[#0F182B]">
                      <td className="py-2.5 px-2 font-sans font-semibold text-white">
                        {isAr ? adj.labelAr : adj.labelEn}
                      </td>
                      <td className="py-2.5 px-2 text-end text-slate-400">
                        {adj.baselineValue}
                      </td>
                      <td className="py-2.5 px-2 text-end text-slate-200">
                        {adj.appliedValue}
                      </td>
                      <td
                        className={`py-2.5 px-2 text-end font-bold ${
                          adj.status === 'locked_insufficient_data'
                            ? 'text-slate-500'
                            : adj.delta !== 0
                              ? 'text-[#F0B90B]'
                              : 'text-[#10B981]'
                        }`}
                      >
                        {adj.recommendedValue}
                      </td>
                      <td className="py-2.5 px-2 text-end text-slate-500">
                        {adj.minBound}..{adj.maxBound}
                      </td>
                      <td className="py-2.5 px-2 font-sans text-[11px] text-slate-300">
                        {isAr ? adj.reasonAr : adj.reasonEn}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-5 pt-3 border-t border-[#152036]">
              <div className="space-y-2.5">
                <h3 className="text-xs font-bold text-white">
                  {isAr ? 'الدروس المستفادة من السجل' : 'Learned Lessons from Outcomes'}
                </h3>
                <div className="divide-y divide-[#152036]">
                  {adaptiveState.learnedLessons.map((lesson) => (
                    <div key={lesson.id} className="py-2.5 first:pt-0 text-xs space-y-1">
                      <div className="font-semibold text-white flex items-center justify-between gap-2">
                        <span
                          className={
                            lesson.severity === 'positive'
                              ? 'text-[#10B981]'
                              : lesson.severity === 'caution'
                                ? 'text-[#F0B90B]'
                                : 'text-sky-300'
                          }
                        >
                          {isAr ? lesson.titleAr : lesson.titleEn}
                        </span>
                        <span className="font-mono text-[11px] text-slate-500">
                          n={lesson.sampleCount}
                        </span>
                      </div>
                      <p className="text-[11px] text-slate-300 leading-relaxed">
                        {isAr ? lesson.detailAr : lesson.detailEn}
                      </p>
                    </div>
                  ))}
                </div>
              </div>

              <div className="space-y-2.5">
                <h3 className="text-xs font-bold text-white">
                  {isAr ? 'سجل التدقيق التكيفي' : 'Adaptive Policy Audit Trail'}
                </h3>
                {adaptiveState.auditTrail.length === 0 ? (
                  <p className="text-xs text-slate-400">
                    {isAr
                      ? 'لم تُطبّق تعديلات تكيفية بعد — يتم تسجيل كل عملية اعتماد أو استعادة هنا.'
                      : 'No policy mutations recorded yet — apply or reset actions appear here.'}
                  </p>
                ) : (
                  <div className="divide-y divide-[#152036]">
                    {adaptiveState.auditTrail.map((aud) => (
                      <div key={aud.id} className="py-2.5 first:pt-0 text-xs space-y-0.5">
                        <div className="flex items-center justify-between text-[11px] font-mono text-slate-400">
                          <span>
                            {readOnly ? aud.action.toUpperCase() : `${aud.action.toUpperCase()} · ${aud.actor}`}
                          </span>
                          <span>{formatDateTime(aud.timestamp, lang)}</span>
                        </div>
                        <div className="text-slate-200">
                          {isAr ? aud.summaryAr : aud.summaryEn}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </section>

          {/* Global Governance, Isolation & Docs */}
          <section className="bg-[#0B1220] border border-[#1B2942] rounded-xl p-5 space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-[#152036]">
              <div>
                <h2 className="text-base font-bold text-white flex items-center gap-2">
                  <ShieldCheck className="w-4 h-4 text-[#10B981]" />
                  <span>
                    {isAr
                      ? 'الحوكمة والأمان وتعدد اللغات'
                      : 'Global Platform, Security & Architecture Docs'}
                  </span>
                </h2>
                <p className="text-xs text-slate-400 mt-0.5">
                  {isAr
                    ? 'عزل معماري يحمي المحرك الأساسي ويوثق جميع القرارات دون بيانات مستقبلية.'
                    : 'Architectural isolation, security invariants, and zero-lookahead documentation.'}
                </p>
              </div>
              <button
                type="button"
                onClick={onToggleLang}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-[#1B2942] bg-[#060A13] hover:border-[#F0B90B] text-xs font-semibold text-white"
              >
                <Globe className="w-3.5 h-3.5 text-sky-400" />
                <span>{isAr ? 'التبديل إلى English' : 'Switch to العربية'}</span>
              </button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-5 text-xs leading-relaxed">
              <div className="space-y-1.5">
                <div className="font-bold text-white flex items-center gap-2">
                  <BookOpen className="w-4 h-4 text-[#F0B90B]" />
                  <span>
                    {isAr
                      ? 'عزل المشروع دون المساس بالمحرك المستقر'
                      : 'Zero-Disruption Modular Isolation'}
                  </span>
                </div>
                <p className="text-slate-300">
                  {isAr
                    ? 'يعمل مركز SCALPINGDZ Quant Intelligence كطبقة تحليلية مستقلة فوق الماسح ومحرك التداول وتيليجرام، دون تعديل صفقات المستخدم أو تغيير مفاتيح التخزين الحالية.'
                    : 'SCALPINGDZ Quant Intelligence operates as an additive layer over existing scan, portfolio, and Telegram engines without altering core live execution invariants.'}
                </p>
              </div>

              <div className="space-y-1.5">
                <div className="font-bold text-white flex items-center gap-2">
                  <ShieldCheck className="w-4 h-4 text-[#10B981]" />
                  <span>
                    {isAr
                      ? 'حوكمة الأمان وحماية الصلاحيات'
                      : 'Security Governance & Access Control'}
                  </span>
                </div>
                <p className="text-slate-300">
                  {isAr
                    ? 'تتحقق كافة نقاط /api/quant/* من جلسة المسؤول النشطة والتحقق من CSRF، مع إبقاء مفاتيح Binance وتيليجرام حصراً على الخادم وتوثيق كل تغيير تكيفي.'
                    : 'All /api/quant/* endpoints require active Admin authentication and CSRF validation; Binance & Telegram secrets remain server-side only.'}
                </p>
              </div>

              <div className="pt-3 border-t border-[#152036] space-y-1.5">
                <div className="font-bold text-white flex items-center gap-2">
                  <TrendingUp className="w-4 h-4 text-sky-400" />
                  <span>
                    {isAr
                      ? 'انضباط الإحصاء والشموع المغلقة'
                      : 'Zero-Lookahead & Statistical Discipline'}
                  </span>
                </div>
                <p className="text-slate-300">
                  {isAr
                    ? 'تُحسب جميع الإشارات والاختبارات والعدادات من الشموع المغلقة والبيانات الحية الموثقة، مع حدود ثقة Wilson 95% ومنع المطاردة السعرية.'
                    : 'Signals, lab tests, and trigger countdowns derive from closed candles & verified order flow with 95% Wilson CIs and strict anti-chasing filters.'}
                </p>
              </div>

              <div className="pt-3 border-t border-[#152036] space-y-1.5">
                <div className="font-bold text-white flex items-center gap-2">
                  <Globe className="w-4 h-4 text-[#F0B90B]" />
                  <span>
                    {isAr
                      ? 'دعم عربي وإنجليزي متكامل'
                      : 'Full Bilingual RTL/LTR Support'}
                  </span>
                </div>
                <p className="text-slate-300">
                  {isAr
                    ? 'يدعم المركز اللغتين العربية (RTL) والإنجليزية (LTR) بالكامل مع أرقام جدولية ثابتة وإمكانية تصدير سجل الأداء والفرص بصيغة JSON.'
                    : 'Every playbook, countdown card, and 5-question inspection renders cleanly in Arabic (RTL) and English (LTR) with tabular numerals and JSON export.'}
                </p>
              </div>
            </div>
          </section>
        </div>
      )}
    </div>
  );
};
