import React, { useCallback, useEffect, useState } from 'react';
import { AlertTriangle, BarChart3, FlaskConical, Play, RefreshCw, ShieldAlert } from 'lucide-react';
import { platformApi } from '../../engine/platformClient.ts';
import type {
  PlatformBacktestRun,
  PlatformSettings,
  StrategyIntelligenceRow,
  StrategyRecommendation,
} from '../../engine/platformTypes.ts';
import type { BacktestSummary, Timeframe } from '../../engine/types.ts';
import type { Language } from '../../i18n.ts';
import { formatDateTime } from '../../utils/format.ts';

interface AdminStrategyIntelligenceViewProps {
  lang: Language;
}

export const AdminStrategyIntelligenceView: React.FC<AdminStrategyIntelligenceViewProps> = ({
  lang,
}) => {
  const isAr = lang === 'ar';
  const [summary, setSummary] = useState<{
    minSampleSize: number;
    successDefinition: PlatformSettings['successDefinition'];
    totalRealSignals: number;
    publishedRealSignals: number;
    completedOutcomes: number;
    excludedDemoSignalsCount: number;
    bestStrategyCandidate: {
      strategyId: string;
      winRatePct: number;
      completedCount: number;
    } | null;
    insufficientSampleWarning: boolean;
    strategies: StrategyIntelligenceRow[];
    recommendations: StrategyRecommendation[];
    recentBacktests: PlatformBacktestRun[];
  } | null>(null);
  const [selectedRow, setSelectedRow] = useState<StrategyIntelligenceRow | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Zero-lookahead Backtest Runner state
  const [btSymbol, setBtSymbol] = useState('BTCUSDT');
  const [btStrategy, setBtStrategy] = useState('earlyDetection');
  const [btTf, setBtTf] = useState<Timeframe>('1h');
  const [btLookback, setBtLookback] = useState(400);
  const [btHolding, setBtHolding] = useState(8);
  const [btFee, setBtFee] = useState(0.1);
  const [btSlippage, setBtSlippage] = useState(0.05);
  const [btRunning, setBtRunning] = useState(false);
  const [btResult, setBtResult] = useState<BacktestSummary | null>(null);

  const loadSummary = useCallback(async () => {
    setLoading(true);
    setError(null);
    const res = await platformApi.getStrategyIntelligenceSummary();
    if (!res.ok || !res.data?.summary) {
      setError(res.error || 'Failed to load strategy intelligence');
      setLoading(false);
      return;
    }
    setSummary(res.data.summary);
    setLoading(false);
  }, []);

  useEffect(() => {
    loadSummary();
  }, [loadSummary]);

  const handleToggleStrategy = async (row: StrategyIntelligenceRow) => {
    const res = await platformApi.updateStrategyConfig(row.strategyId, {
      isEnabled: !row.isEnabled,
    });
    if (!res.ok) {
      setError(res.error || 'Failed to update strategy');
      return;
    }
    await loadSummary();
  };

  const handleRunBacktest = async (e: React.FormEvent) => {
    e.preventDefault();
    setBtRunning(true);
    setError(null);
    const res = await platformApi.runPlatformBacktest({
      symbol: btSymbol.trim().toUpperCase(),
      strategy: btStrategy,
      timeframe: btTf,
      lookbackBars: btLookback,
      holdingBars: btHolding,
      feePct: btFee,
      slippagePct: btSlippage,
      minScore: 65,
    });
    setBtRunning(false);
    if (!res.ok || !res.data) {
      setError(res.error || 'Backtest failed');
      return;
    }
    setBtResult(res.data.fullSummary);
    await loadSummary();
  };

  if (loading && !summary) {
    return (
      <div className="p-6 text-xs text-slate-500">
        {isAr ? 'جاري تحميل مركز قياس الاستراتيجيات...' : 'Loading Strategy Intelligence Center...'}
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="bg-[#FFFFFF] border border-[#DCE4EF] rounded-xl p-5 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-lg font-bold text-slate-900 flex items-center gap-2">
            <BarChart3 className="w-5 h-5 text-[#C58B16]" />
            <span>
              {isAr ? 'مركز قياس ومقارنة الاستراتيجيات الفعلي' : 'Strategy Intelligence & Outcome Evaluation'}
            </span>
          </h2>
          <p className="text-xs text-slate-500 mt-1">
            {isAr
              ? 'يقارن الأداء الحقيقي فقط بالعملات، مع حساب الرسوم والانزلاق السعري واستبعاد كامل للوضع التجريبي.'
              : 'Evaluates genuine real-signal outcomes including fees & slippage while strictly excluding Demo data.'}
          </p>
        </div>

        <button
          type="button"
          onClick={loadSummary}
          className="inline-flex items-center gap-1.5 px-3 py-2 text-xs rounded-lg border border-[#DCE4EF] text-slate-700 hover:border-slate-500"
        >
          <RefreshCw className="w-3.5 h-3.5" />
          <span>{isAr ? 'تحديث القياس' : 'Refresh'}</span>
        </button>
      </div>

      {error && (
        <div className="p-3.5 rounded-lg bg-rose-50 border border-rose-500/40 text-xs text-rose-700">
          {error}
        </div>
      )}

      {summary && (
        <>
          {/* Sample Size & Demo Exclusion KPI Strip */}
          <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
            <div className="bg-[#FFFFFF] border border-[#DCE4EF] rounded-xl p-4">
              <div className="text-xs text-slate-500">{isAr ? 'الإشارات الحقيقية' : 'Real Signals'}</div>
              <div className="text-xl font-bold font-mono tabular-nums text-slate-900 mt-1">
                {summary.totalRealSignals}
              </div>
            </div>
            <div className="bg-[#FFFFFF] border border-[#DCE4EF] rounded-xl p-4">
              <div className="text-xs text-slate-500">{isAr ? 'المنشورة للأعضاء' : 'Published Real'}</div>
              <div className="text-xl font-bold font-mono tabular-nums text-slate-900 mt-1">
                {summary.publishedRealSignals}
              </div>
            </div>
            <div className="bg-[#FFFFFF] border border-[#DCE4EF] rounded-xl p-4">
              <div className="text-xs text-slate-500">{isAr ? 'النتائج المكتملة' : 'Completed Outcomes'}</div>
              <div className="text-xl font-bold font-mono tabular-nums text-emerald-400 mt-1">
                {summary.completedOutcomes}
              </div>
            </div>
            <div className="bg-[#FFFFFF] border border-[#DCE4EF] rounded-xl p-4">
              <div className="text-xs text-slate-500">{isAr ? 'بيانات Demo المستبعدة' : 'Excluded Demo Records'}</div>
              <div className="text-xl font-bold font-mono tabular-nums text-amber-300 mt-1">
                {summary.excludedDemoSignalsCount}
              </div>
            </div>
            <div className="bg-[#FFFFFF] border border-[#DCE4EF] rounded-xl p-4">
              <div className="text-xs text-slate-500">{isAr ? 'الحد الأدنى للمقارنة' : 'Min Sample Size'}</div>
              <div className="text-xl font-bold font-mono tabular-nums text-[#C58B16] mt-1">
                {summary.minSampleSize}
              </div>
            </div>
          </div>

          {/* Honest Best-Strategy Guardrail */}
          {summary.insufficientSampleWarning || !summary.bestStrategyCandidate ? (
            <div className="bg-amber-500/10 border border-amber-500/40 rounded-xl p-4 flex items-start gap-3 text-xs text-amber-700">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-400" />
              <div>
                <div className="font-semibold">
                  {isAr
                    ? 'العينة غير كافية لإعلان "أفضل استراتيجية" بشكل موثوق'
                    : 'Insufficient Completed Sample to Declare a Leading Strategy'}
                </div>
                <p className="text-amber-700/80 mt-0.5">
                  {isAr
                    ? `يتطلب النظام على الأقل ${summary.minSampleSize} نتيجة مكتملة لكل استراتيجية قبل ترشيح الأفضل حتى لا يتم الخداع بأرقام عينة صغيرة.`
                    : `At least ${summary.minSampleSize} completed real outcomes per strategy are required before ranking a top performer.`}
                </p>
              </div>
            </div>
          ) : (
            <div className="bg-emerald-500/10 border border-emerald-500/40 rounded-xl p-4 flex items-center justify-between gap-3 text-xs">
              <div>
                <span className="text-emerald-300 font-semibold">
                  {isAr ? 'الأعلى التزاماً بالعينة الكافية:' : 'Qualified Top Performer:'}
                </span>{' '}
                <span className="font-bold text-slate-900 ms-1">
                  {summary.bestStrategyCandidate.strategyId}
                </span>
              </div>
              <div className="font-mono tabular-nums text-emerald-300 font-semibold">
                {summary.bestStrategyCandidate.winRatePct}% ({summary.bestStrategyCandidate.completedCount} completed)
              </div>
            </div>
          )}

          {/* Strategy Comparison Table */}
          <div className="bg-[#FFFFFF] border border-[#DCE4EF] rounded-xl overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="border-b border-[#DCE4EF] text-slate-500">
                  <th className="py-3 px-4 text-start font-medium">{isAr ? 'الاستراتيجية' : 'Strategy'}</th>
                  <th className="py-3 px-4 text-end font-medium">{isAr ? 'مكتشفة / منشورة' : 'Disc. / Pub.'}</th>
                  <th className="py-3 px-4 text-end font-medium">{isAr ? 'مكتملة / غير مكتملة' : 'Comp. / Incomp.'}</th>
                  <th className="py-3 px-4 text-end font-medium">{isAr ? 'نسبة النجاح' : 'Win Rate'}</th>
                  <th className="py-3 px-4 text-end font-medium">MFE / MAE</th>
                  <th className="py-3 px-4 text-end font-medium">{isAr ? 'العائد الصافي' : 'Avg Net %'}</th>
                  <th className="py-3 px-4 text-center font-medium">{isAr ? 'الحالة' : 'Status'}</th>
                </tr>
              </thead>
              <tbody>
                {summary.strategies.map((row) => (
                  <tr
                    key={row.strategyId}
                    onClick={() => setSelectedRow(row)}
                    className="border-b border-[#DCE4EF]/60 last:border-0 hover:bg-[#101A2E] cursor-pointer"
                  >
                    <td className="py-3 px-4">
                      <div className="font-semibold text-slate-900">
                        {isAr ? row.nameAr : row.nameEn}
                      </div>
                      <div className="text-[11px] text-slate-500 font-mono">
                        {row.strategyId} · v{row.version}
                      </div>
                    </td>
                    <td className="py-3 px-4 text-end font-mono tabular-nums text-slate-700">
                      {row.discoveredCount} / {row.publishedCount}
                    </td>
                    <td className="py-3 px-4 text-end font-mono tabular-nums text-slate-700">
                      {row.completedCount} / {row.incompleteCount}
                    </td>
                    <td className="py-3 px-4 text-end font-mono tabular-nums font-semibold">
                      {row.winRatePct !== null ? (
                        <span className={row.sampleSufficient ? 'text-emerald-400' : 'text-amber-300'}>
                          {row.winRatePct}%{!row.sampleSufficient ? ' *' : ''}
                        </span>
                      ) : (
                        <span className="text-slate-500">—</span>
                      )}
                    </td>
                    <td className="py-3 px-4 text-end font-mono tabular-nums text-slate-600">
                      {row.avgMaxFavorablePct !== null ? `+${row.avgMaxFavorablePct}%` : '—'} /{' '}
                      {row.avgMaxAdversePct !== null ? `-${row.avgMaxAdversePct}%` : '—'}
                    </td>
                    <td className="py-3 px-4 text-end font-mono tabular-nums">
                      {row.avgFinalReturnPct !== null ? (
                        <span
                          className={
                            row.avgFinalReturnPct >= 0 ? 'text-emerald-400' : 'text-rose-400'
                          }
                        >
                          {row.avgFinalReturnPct >= 0 ? '+' : ''}
                          {row.avgFinalReturnPct}%
                        </span>
                      ) : (
                        '—'
                      )}
                    </td>
                    <td className="py-3 px-4 text-center" onClick={(e) => e.stopPropagation()}>
                      <button
                        type="button"
                        onClick={() => handleToggleStrategy(row)}
                        className={`px-2.5 py-1 rounded text-[11px] font-medium ${
                          row.isEnabled
                            ? 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/30'
                            : 'bg-slate-100 text-slate-500 border border-[#DCE4EF]'
                        }`}
                      >
                        {row.isEnabled ? (isAr ? 'مفعّلة' : 'Enabled') : (isAr ? 'معطّلة' : 'Disabled')}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Drilldown Panel for Selected Strategy */}
          {selectedRow && (
            <div className="bg-[#FFFFFF] border border-[#DCE4EF] rounded-xl p-5 space-y-4">
              <div className="flex items-center justify-between border-b border-[#DCE4EF] pb-3">
                <div>
                  <h3 className="text-sm font-bold text-slate-900">
                    {isAr ? selectedRow.nameAr : selectedRow.nameEn} ({selectedRow.strategyId})
                  </h3>
                  <p className="text-[11px] text-slate-500 font-mono">
                    {selectedRow.periodStart
                      ? `${formatDateTime(selectedRow.periodStart, lang)} → ${formatDateTime(
                          selectedRow.periodEnd,
                          lang
                        )}`
                      : isAr
                        ? 'لا توجد فترة قياس مسجلة بعد'
                        : 'No recorded evaluation period yet'}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setSelectedRow(null)}
                  className="text-xs text-slate-500 hover:text-slate-900"
                >
                  {isAr ? 'إغلاق' : 'Close'}
                </button>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs">
                <div className="p-3 rounded-lg bg-[#F3F6FB] border border-[#DCE4EF] space-y-2">
                  <div className="font-semibold text-slate-900">{isAr ? 'حسب الفريم الزمني' : 'By Timeframe'}</div>
                  {selectedRow.byTimeframe.length === 0 ? (
                    <div className="text-slate-500">—</div>
                  ) : (
                    selectedRow.byTimeframe.map((tf) => (
                      <div key={tf.timeframe} className="flex justify-between font-mono tabular-nums">
                        <span className="text-slate-600">{tf.timeframe}</span>
                        <span className="text-slate-500">
                          n={tf.completed}/{tf.total} · {tf.winRatePct !== null ? `${tf.winRatePct}%` : '—'}
                        </span>
                      </div>
                    ))
                  )}
                </div>

                <div className="p-3 rounded-lg bg-[#F3F6FB] border border-[#DCE4EF] space-y-2">
                  <div className="font-semibold text-slate-900">{isAr ? 'حسب حالة السوق' : 'By Market Regime'}</div>
                  {selectedRow.byRegime.length === 0 ? (
                    <div className="text-slate-500">—</div>
                  ) : (
                    selectedRow.byRegime.map((rg) => (
                      <div key={rg.regime} className="flex justify-between font-mono tabular-nums">
                        <span className="text-slate-600">{rg.regime}</span>
                        <span className="text-slate-500">
                          n={rg.completed}/{rg.total} · {rg.winRatePct !== null ? `${rg.winRatePct}%` : '—'}
                        </span>
                      </div>
                    ))
                  )}
                </div>

                <div className="p-3 rounded-lg bg-[#F3F6FB] border border-[#DCE4EF] space-y-2">
                  <div className="font-semibold text-slate-900">{isAr ? 'أكثر العملات' : 'Top Pairs'}</div>
                  {selectedRow.bySymbol.length === 0 ? (
                    <div className="text-slate-500">—</div>
                  ) : (
                    selectedRow.bySymbol.slice(0, 6).map((sym) => (
                      <div key={sym.symbol} className="flex justify-between font-mono tabular-nums">
                        <span className="text-slate-600">{sym.symbol}</span>
                        <span className="text-slate-500">
                          n={sym.completed}/{sym.total} · {sym.winRatePct !== null ? `${sym.winRatePct}%` : '—'}
                        </span>
                      </div>
                    ))
                  )}
                </div>
              </div>
            </div>
          )}

          {/* Review Recommendations (Never auto-applied) */}
          {summary.recommendations.length > 0 && (
            <div className="bg-[#FFFFFF] border border-[#DCE4EF] rounded-xl p-5 space-y-3">
              <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
                <ShieldAlert className="w-4 h-4 text-[#C58B16]" />
                <span>
                  {isAr
                    ? 'توصيات المراجعة الكمية (لا تُعدّل أي إعداد تلقائياً)'
                    : 'Quantitative Review Recommendations (Manual Approval Only)'}
                </span>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
                {summary.recommendations.map((rec) => (
                  <div key={rec.id} className="p-3.5 rounded-lg bg-[#F3F6FB] border border-[#DCE4EF]">
                    <div className="font-semibold text-slate-900">
                      {isAr ? rec.titleAr : rec.titleEn}
                    </div>
                    <p className="text-slate-500 mt-1 leading-relaxed">
                      {isAr ? rec.summaryAr : rec.summaryEn}
                    </p>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Historical Zero-Lookahead Backtest Runner */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            <form
              onSubmit={handleRunBacktest}
              className="lg:col-span-5 bg-[#FFFFFF] border border-[#DCE4EF] rounded-xl p-5 space-y-4"
            >
              <div className="flex items-center gap-2 text-sm font-semibold text-slate-900 border-b border-[#DCE4EF] pb-3">
                <FlaskConical className="w-4 h-4 text-[#C58B16]" />
                <span>
                  {isAr ? 'اختبار تاريخي بدون نظرة مستقبلية (Zero-Lookahead)' : 'Historical Zero-Lookahead Backtest'}
                </span>
              </div>

              <div className="grid grid-cols-2 gap-3 text-xs">
                <div>
                  <label className="block text-slate-600 mb-1">{isAr ? 'العملة' : 'Symbol'}</label>
                  <input
                    type="text"
                    value={btSymbol}
                    onChange={(e) => setBtSymbol(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg bg-[#F3F6FB] border border-[#DCE4EF] text-slate-900 font-mono uppercase"
                  />
                </div>
                <div>
                  <label className="block text-slate-600 mb-1">{isAr ? 'الفريم' : 'Timeframe'}</label>
                  <select
                    value={btTf}
                    onChange={(e) => setBtTf(e.target.value as Timeframe)}
                    className="w-full px-3 py-2 rounded-lg bg-[#F3F6FB] border border-[#DCE4EF] text-slate-900"
                  >
                    {['5m', '15m', '30m', '1h', '4h', '1d'].map((tf) => (
                      <option key={tf} value={tf}>
                        {tf}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="col-span-2">
                  <label className="block text-slate-600 mb-1">{isAr ? 'الاستراتيجية' : 'Strategy'}</label>
                  <select
                    value={btStrategy}
                    onChange={(e) => setBtStrategy(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg bg-[#F3F6FB] border border-[#DCE4EF] text-slate-900"
                  >
                    <option value="earlyDetection">Early Detection</option>
                    <option value="preBreakout">Pre-Breakout</option>
                    <option value="breakout">Breakout</option>
                    <option value="scalping">Scalping</option>
                    <option value="explosion">Explosion</option>
                    <option value="momentum">Momentum</option>
                  </select>
                </div>
                <div>
                  <label className="block text-slate-600 mb-1">{isAr ? 'عدد الشموع' : 'Lookback Bars'}</label>
                  <input
                    type="number"
                    min={120}
                    max={1000}
                    value={btLookback}
                    onChange={(e) => setBtLookback(Number(e.target.value) || 400)}
                    className="w-full px-3 py-2 rounded-lg bg-[#F3F6FB] border border-[#DCE4EF] text-slate-900 font-mono"
                  />
                </div>
                <div>
                  <label className="block text-slate-600 mb-1">{isAr ? 'مدة الاحتفاظ (شموع)' : 'Holding Bars'}</label>
                  <input
                    type="number"
                    min={1}
                    max={48}
                    value={btHolding}
                    onChange={(e) => setBtHolding(Number(e.target.value) || 8)}
                    className="w-full px-3 py-2 rounded-lg bg-[#F3F6FB] border border-[#DCE4EF] text-slate-900 font-mono"
                  />
                </div>
                <div>
                  <label className="block text-slate-600 mb-1">{isAr ? 'العمولة %' : 'Fee %'}</label>
                  <input
                    type="number"
                    step="0.01"
                    min={0}
                    max={1}
                    value={btFee}
                    onChange={(e) => setBtFee(Number(e.target.value))}
                    className="w-full px-3 py-2 rounded-lg bg-[#F3F6FB] border border-[#DCE4EF] text-slate-900 font-mono"
                  />
                </div>
                <div>
                  <label className="block text-slate-600 mb-1">{isAr ? 'الانزلاق %' : 'Slippage %'}</label>
                  <input
                    type="number"
                    step="0.01"
                    min={0}
                    max={1}
                    value={btSlippage}
                    onChange={(e) => setBtSlippage(Number(e.target.value))}
                    className="w-full px-3 py-2 rounded-lg bg-[#F3F6FB] border border-[#DCE4EF] text-slate-900 font-mono"
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={btRunning}
                className="w-full py-2.5 px-4 rounded-lg bg-[#C58B16] text-[#F3F6FB] font-semibold text-xs inline-flex items-center justify-center gap-2 disabled:opacity-50"
              >
                <Play className="w-3.5 h-3.5" />
                <span>
                  {btRunning
                    ? isAr
                      ? 'جاري الاختبار التاريخي...'
                      : 'Running Zero-Lookahead Backtest...'
                    : isAr
                      ? 'تشغيل الاختبار وتسجيل النتيجة'
                      : 'Run & Record Backtest'}
                </span>
              </button>

              {btResult && (
                <div className="p-3 rounded-lg bg-[#F3F6FB] border border-[#DCE4EF] grid grid-cols-2 gap-2 text-xs font-mono tabular-nums">
                  <div>Signals: {btResult.signalCount}</div>
                  <div>Win After Fees: {btResult.winRateAfterFeesPct}%</div>
                  <div>Max DD: {btResult.maxDrawdownPct}%</div>
                  <div>PF: {btResult.profitFactor ?? '—'}</div>
                </div>
              )}
            </form>

            {/* Saved Backtests Table */}
            <div className="lg:col-span-7 bg-[#FFFFFF] border border-[#DCE4EF] rounded-xl p-5 space-y-3">
              <h3 className="text-sm font-semibold text-slate-900">
                {isAr ? 'سجل الاختبارات التاريخية المحفوظة' : 'Recorded Backtest Runs'}
              </h3>
              {summary.recentBacktests.length === 0 ? (
                <p className="text-xs text-slate-500">
                  {isAr ? 'لم يتم تشغيل اختبارات محفوظة بعد.' : 'No recorded backtests yet.'}
                </p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-xs">
                    <thead>
                      <tr className="border-b border-[#DCE4EF] text-slate-500">
                        <th className="py-2 px-3 text-start font-medium">{isAr ? 'العملة / الاستراتيجية' : 'Run'}</th>
                        <th className="py-2 px-3 text-end font-medium">n</th>
                        <th className="py-2 px-3 text-end font-medium">Win%</th>
                        <th className="py-2 px-3 text-end font-medium">MaxDD%</th>
                        <th className="py-2 px-3 text-end font-medium">OOS%</th>
                      </tr>
                    </thead>
                    <tbody>
                      {summary.recentBacktests.map((run) => (
                        <tr key={run.id} className="border-b border-[#DCE4EF]/50 last:border-0">
                          <td className="py-2 px-3">
                            <div className="font-semibold text-slate-900">
                              {run.symbol} · {run.timeframe} · {run.strategyId}
                            </div>
                            <div className="text-[11px] text-slate-500 font-mono">
                              {formatDateTime(run.createdAt, lang)} · Fee {run.feePct}% + Slip {run.slippagePct}%
                            </div>
                          </td>
                          <td className="py-2 px-3 text-end font-mono tabular-nums text-slate-700">
                            {run.summary.signalCount}
                          </td>
                          <td className="py-2 px-3 text-end font-mono tabular-nums text-emerald-400">
                            {run.summary.winRateAfterFeesPct}%
                          </td>
                          <td className="py-2 px-3 text-end font-mono tabular-nums text-rose-400">
                            {run.summary.maxDrawdownPct}%
                          </td>
                          <td className="py-2 px-3 text-end font-mono tabular-nums text-slate-600">
                            {run.summary.outOfSampleWinRatePct !== null
                              ? `${run.summary.outOfSampleWinRatePct}%`
                              : '—'}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>
        </>
      )}
    </div>
  );
};
