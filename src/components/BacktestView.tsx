import {
  CandlestickSeries,
  ColorType,
  createChart,
  createSeriesMarkers,
  type SeriesMarker,
  type Time,
} from 'lightweight-charts';
import { Play } from 'lucide-react';
import React, { useEffect, useRef, useState } from 'react';
import { runClientBacktest, safeFetchJson } from '../engine/binanceClient.ts';
import type {
  BacktestStrategyId,
  BacktestSummary,
  Candle,
  Language,
  Timeframe,
  ALL_TIMEFRAMES,
} from '../engine/types.ts';
import { formatDateTime, formatPct, formatPrice } from '../utils/format.ts';

interface BacktestViewProps {
  availableSymbols: string[];
  lang: Language;
}

const TIMEFRAME_DURATION_MS: Record<Timeframe, number> = {
  '1m': 60_000,
  '3m': 180_000,
  '5m': 300_000,
  '15m': 900_000,
  '30m': 1_800_000,
  '1h': 3_600_000,
  '2h': 7_200_000,
  '4h': 14_400_000,
  '6h': 21_600_000,
  '12h': 43_200_000,
  '1d': 86_400_000,
};

const DEFAULT_CONFIRM_TIMEFRAME: Partial<Record<Timeframe, Timeframe>> = {
  '5m': '15m',
  '15m': '1h',
  '1h': '4h',
  '4h': '12h',
};

const STRATEGIES: Array<{
  id: BacktestStrategyId;
  ar: string;
  en: string;
}> = [
  { id: 'preExplosion', ar: 'محرك ما قبل الانفجار المؤسسي', en: 'Institutional Pre-Explosion Engine' },
  { id: 'scalpingExplosion', ar: 'سكالبينغ قيد الانفجار', en: 'Exploding Scalps' },
  { id: 'earlyDetection', ar: 'محرك الكشف المبكر المتقدم', en: 'Advanced Early Detection' },
  { id: 'preBreakout', ar: 'ما قبل الاختراق', en: 'Pre-Breakout Scanner' },
  { id: 'explosion', ar: 'الانفجارات / الارتداد', en: 'Explosion / Rebound' },
  { id: 'momentum', ar: 'الزخم', en: 'Momentum Scanner' },
  { id: 'scalping', ar: 'السكالبينج', en: 'Scalping Scanner' },
  { id: 'breakout', ar: 'الاختراق', en: 'Breakout Scanner' },
];

export const BacktestView: React.FC<BacktestViewProps> = ({
  availableSymbols,
  lang,
}) => {
  const isAr = lang === 'ar';
  const [symbol, setSymbol] = useState(availableSymbols[0] || 'BTCUSDT');
  const [strategy, setStrategy] =
    useState<BacktestStrategyId>('preExplosion');
  const [timeframe, setTimeframe] = useState<Timeframe>('1h');
  const [confirmTimeframe, setConfirmTimeframe] = useState<Timeframe>('4h');
  const confirmTimeframeOptions = ALL_TIMEFRAMES.filter(
    (tf) => TIMEFRAME_DURATION_MS[tf] > TIMEFRAME_DURATION_MS[timeframe]
  );
  const effectiveConfirmTimeframe = confirmTimeframeOptions.includes(confirmTimeframe)
    ? confirmTimeframe
    : confirmTimeframeOptions[0] ?? timeframe;
  const lookbackBars = 500;
  const [lookbackBarsState, setLookbackBarsState] = useState(lookbackBars);
  const [holdingBars, setHoldingBars] = useState(8);
  const [feePct, setFeePct] = useState(0.1);
  const [slippagePct, setSlippagePct] = useState(0.05);
  const [minScore, setMinScore] = useState(60);
  const [useAtrStops, setUseAtrStops] = useState(true);
  const [stopLossPct, setStopLossPct] = useState<number>(0);
  const [takeProfitPct, setTakeProfitPct] = useState<number>(0);

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [summary, setSummary] = useState<BacktestSummary | null>(null);
  const [candles, setCandles] = useState<Candle[]>([]);
  const [comparison, setComparison] = useState<
    Array<{ strategy: string; summary: BacktestSummary }>
  >([]);

  const chartRef = useRef<HTMLDivElement>(null);

  const runTest = async () => {
    setLoading(true);
    setError(null);
    const comparisonKey = `${strategy}:${timeframe}${strategy === 'earlyDetection' && confirmTimeframeOptions.length > 0 ? `:${effectiveConfirmTimeframe}` : ''}`;
    const payload = {
      symbol,
      strategy,
      timeframe,
      confirmTimeframe:
        strategy === 'earlyDetection' && confirmTimeframeOptions.length > 0
          ? effectiveConfirmTimeframe
          : undefined,
      lookbackBars: lookbackBarsState,
      holdingBars,
      feePct,
      slippagePct,
      minScore,
      useAtrStops,
      stopLossPct: stopLossPct > 0 ? stopLossPct : undefined,
      takeProfitPct: takeProfitPct > 0 ? takeProfitPct : undefined,
    };
    try {
      const res = await safeFetchJson<{
        ok: boolean;
        summary: BacktestSummary;
        candles: Candle[];
        error?: string;
      }>(
        '/api/backtest',
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        },
        8000
      );

      if (res.ok && res.data && res.data.ok && res.data.summary) {
        setSummary(res.data.summary);
        setCandles(res.data.candles || []);
        setComparison((prev) => {
          const filtered = prev.filter((p) => p.strategy !== comparisonKey);
          return [
            { strategy: comparisonKey, summary: res.data!.summary },
            ...filtered,
          ].slice(0, 8);
        });
        return;
      }

      // Direct client-side backtest fallback for static preview / GitHub Pages
      const clientRes = await runClientBacktest(payload);

      setSummary(clientRes.summary);
      setCandles(clientRes.candles);
      setComparison((prev) => {
        const filtered = prev.filter((p) => p.strategy !== comparisonKey);
        return [
          { strategy: comparisonKey, summary: clientRes.summary },
          ...filtered,
        ].slice(0, 8);
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Backtest failed');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (!candles.length || !summary || !chartRef.current) return;

    const chart = createChart(chartRef.current, {
      layout: {
        background: { type: ColorType.Solid, color: '#090F1C' },
        textColor: '#94A3B8',
      },
      grid: {
        vertLines: { color: '#141F35' },
        horzLines: { color: '#141F35' },
      },
      width: chartRef.current.clientWidth,
      height: 330,
      timeScale: { timeVisible: true, borderColor: '#1E2D47' },
      rightPriceScale: { borderColor: '#1E2D47' },
    });

    const series = chart.addSeries(CandlestickSeries, {
      upColor: '#10B981',
      downColor: '#EF4444',
      borderUpColor: '#10B981',
      borderDownColor: '#EF4444',
      wickUpColor: '#10B981',
      wickDownColor: '#EF4444',
    });

    series.setData(
      candles.map((c) => ({
        time: Math.floor(c.openTime / 1000) as Time,
        open: c.o,
        high: c.h,
        low: c.l,
        close: c.c,
      }))
    );

    const markers: SeriesMarker<Time>[] = summary.trades.map((tr) => ({
      time: Math.floor(tr.time / 1000) as Time,
      position: 'belowBar',
      color: tr.netReturnPct >= 0 ? '#10B981' : '#EF4444',
      shape: 'arrowUp',
      text: `${tr.score}`,
    }));

    if (markers.length) {
      createSeriesMarkers(series, markers);
    }
    chart.timeScale().fitContent();

    const onResize = () => {
      if (chartRef.current) {
        chart.applyOptions({ width: chartRef.current.clientWidth });
      }
    };
    window.addEventListener('resize', onResize);
    return () => {
      window.removeEventListener('resize', onResize);
      chart.remove();
    };
  }, [candles, summary]);

  return (
    <div className="space-y-4">
      <div className="bg-[#0B1220] border border-[#1B2942] rounded-xl p-5 space-y-4">
        <div>
          <h2 className="text-lg font-bold text-white">
            {isAr
              ? 'وحدة الاختبار التاريخي (Zero-Lookahead Backtesting)'
              : 'Historical Backtesting Engine (Zero Look-Ahead Bias)'}
          </h2>
          <p className="text-xs text-slate-400 mt-1">
            {isAr
              ? 'تُحسب الإشارات على الشموع التاريخية المغلقة فقط دون استخدام أي بيانات مستقبلية، مع احتساب الرسوم والانزلاق السعري. النتائج التاريخية لا تضمن الأداء المستقبلي.'
              : 'Signals are evaluated strictly on historical closed candles with zero look-ahead bias, including configurable fees and slippage. Historical results do not guarantee future performance.'}
          </p>
        </div>

        <div className="grid grid-cols-2 md:grid-cols-4 lg:grid-cols-8 gap-3 text-xs">
          <div>
            <label className="block text-slate-400 mb-1">
              {isAr ? 'العملة' : 'Symbol'}
            </label>
            <select
              value={symbol}
              onChange={(e) => setSymbol(e.target.value)}
              className="w-full bg-[#060A13] border border-[#1E2D47] rounded-lg px-2.5 py-2 text-white"
            >
              {(availableSymbols.length
                ? availableSymbols
                : ['BTCUSDT', 'ETHUSDT', 'SOLUSDT', 'BNBUSDT']
              ).map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
          </div>

          <div className="col-span-2">
            <label className="block text-slate-400 mb-1">
              {isAr ? 'الاستراتيجية' : 'Strategy'}
            </label>
            <select
              value={strategy}
              onChange={(e) =>
                setStrategy(e.target.value as BacktestStrategyId)
              }
              className="w-full bg-[#060A13] border border-[#1E2D47] rounded-lg px-2.5 py-2 text-white"
            >
              {STRATEGIES.map((st) => (
                <option key={st.id} value={st.id}>
                  {isAr ? st.ar : st.en}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-slate-400 mb-1">
              {isAr ? 'الإطار' : 'Timeframe'}
            </label>
            <select
              value={timeframe}
              onChange={(e) => {
                const nextTimeframe = e.target.value as Timeframe;
                setTimeframe(nextTimeframe);
                setConfirmTimeframe(
                  DEFAULT_CONFIRM_TIMEFRAME[nextTimeframe] ??
                    ALL_TIMEFRAMES.find(
                      (tf) => TIMEFRAME_DURATION_MS[tf] > TIMEFRAME_DURATION_MS[nextTimeframe]
                    ) ??
                    nextTimeframe
                );
              }}
              className="w-full bg-[#060A13] border border-[#1E2D47] rounded-lg px-2.5 py-2 text-white"
            >
              {(['5m', '15m', '1h', '4h', '1d'] as Timeframe[]).map((tf) => (
                <option key={tf} value={tf}>
                  {tf}
                </option>
              ))}
            </select>
          </div>

          {strategy === 'earlyDetection' && (
            <div>
              <label className="block text-slate-400 mb-1">
                {isAr ? 'إطار التأكيد الأعلى' : 'Higher Confirm TF'}
              </label>
              <select
                value={effectiveConfirmTimeframe}
                disabled={confirmTimeframeOptions.length === 0}
                onChange={(e) => setConfirmTimeframe(e.target.value as Timeframe)}
                className="w-full bg-[#060A13] border border-[#1E2D47] rounded-lg px-2.5 py-2 text-white disabled:opacity-50"
              >
                {confirmTimeframeOptions.length > 0 ? confirmTimeframeOptions.map((tf) => (
                  <option key={tf} value={tf}>{tf}</option>
                )) : <option value={timeframe}>{isAr ? 'لا يوجد إطار أعلى' : 'No higher timeframe'}</option>}
              </select>
            </div>
          )}

          <div>
            <label className="block text-slate-400 mb-1">
              {isAr ? 'عدد الشموع' : 'Lookback Bars'}
            </label>
            <input
              type="number"
              min={150}
              max={1000}
              value={lookbackBars}
              onChange={(e) => setLookbackBars(Number(e.target.value))}
              className="w-full bg-[#060A13] border border-[#1E2D47] rounded-lg px-2.5 py-2 text-white font-mono"
            />
          </div>

          <div>
            <label className="block text-slate-400 mb-1">
              {isAr ? 'شموع القياس' : 'Hold Bars'}
            </label>
            <input
              type="number"
              min={1}
              max={48}
              value={holdingBars}
              onChange={(e) => setHoldingBars(Number(e.target.value))}
              className="w-full bg-[#060A13] border border-[#1E2D47] rounded-lg px-2.5 py-2 text-white font-mono"
            />
          </div>

          <div>
            <label className="block text-slate-400 mb-1">
              {isAr ? 'الرسوم %' : 'Fee %'}
            </label>
            <input
              type="number"
              step="0.01"
              min={0}
              max={1}
              value={feePct}
              onChange={(e) => setFeePct(Number(e.target.value))}
              className="w-full bg-[#060A13] border border-[#1E2D47] rounded-lg px-2.5 py-2 text-white font-mono"
            />
          </div>

          <div>
            <label className="block text-slate-400 mb-1">
              {isAr ? 'الانزلاق %' : 'Slippage %'}
            </label>
            <input
              type="number"
              step="0.01"
              min={0}
              max={1}
              value={slippagePct}
              onChange={(e) => setSlippagePct(Number(e.target.value))}
              className="w-full bg-[#060A13] border border-[#1E2D47] rounded-lg px-2.5 py-2 text-white font-mono"
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
          <div className="flex flex-wrap items-center gap-3 text-xs">
            <div className="flex items-center gap-1.5">
              <span className="text-slate-400">
                {isAr ? 'الحد الأدنى:' : 'Min Score:'}
              </span>
              <input
                type="number"
                min={30}
                max={95}
                value={minScore}
                onChange={(e) => setMinScore(Number(e.target.value))}
                className="w-16 bg-[#060A13] border border-[#1E2D47] rounded-lg px-2 py-1.5 text-white font-mono"
              />
            </div>

            <button
              type="button"
              onClick={() => setUseAtrStops((v) => !v)}
              className={`px-2.5 py-1.5 rounded-lg border font-semibold ${
                useAtrStops
                  ? 'bg-[#10B981]/15 border-[#10B981]/50 text-[#10B981]'
                  : 'bg-[#060A13] border-[#1E2D47] text-slate-400'
              }`}
            >
              {isAr ? 'أهداف/وقف ATR (1.5x / 3x)' : 'ATR Stops (1.5x SL / 3x TP)'}
            </button>

            <div className="flex items-center gap-1.5">
              <span className="text-slate-400">SL%:</span>
              <input
                type="number"
                step="0.5"
                min={0}
                max={20}
                value={stopLossPct}
                onChange={(e) => setStopLossPct(Number(e.target.value))}
                placeholder="ATR"
                className="w-16 bg-[#060A13] border border-[#1E2D47] rounded-lg px-2 py-1.5 text-white font-mono"
              />
            </div>

            <div className="flex items-center gap-1.5">
              <span className="text-slate-400">TP%:</span>
              <input
                type="number"
                step="0.5"
                min={0}
                max={40}
                value={takeProfitPct}
                onChange={(e) => setTakeProfitPct(Number(e.target.value))}
                placeholder="ATR"
                className="w-16 bg-[#060A13] border border-[#1E2D47] rounded-lg px-2 py-1.5 text-white font-mono"
              />
            </div>
          </div>

          <button
            type="button"
            onClick={runTest}
            disabled={loading}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#F0B90B] hover:bg-[#e5ae06] text-[#060A13] font-bold text-xs disabled:opacity-50"
          >
            <Play className="w-4 h-4" />
            <span>
              {loading
                ? isAr
                  ? 'جارٍ الاختبار...'
                  : 'Running Backtest...'
                : isAr
                  ? 'تشغيل الاختبار التاريخي'
                  : 'Run Historical Backtest'}
            </span>
          </button>
        </div>

        {error && <div className="text-xs text-[#EF4444]">{error}</div>}
      </div>

      {summary && (
        <>
          {/* Summary KPI Strip */}
          <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-3">
            <div className="bg-[#0B1220] border border-[#1B2942] rounded-xl p-3.5">
              <div className="text-[11px] text-slate-400">
                {isAr ? 'الإشارات' : 'Signals'}
              </div>
              <div className="text-xl font-bold font-mono tabular-nums text-white mt-1">
                {summary.signalCount}
              </div>
            </div>
            <div className="bg-[#0B1220] border border-[#1B2942] rounded-xl p-3.5">
              <div className="text-[11px] text-slate-400">
                {isAr ? 'نسبة الفوز' : 'Win Rate'}
              </div>
              <div className="text-xl font-bold font-mono tabular-nums text-[#F0B90B] mt-1">
                {summary.winRateAfterFeesPct.toFixed(1)}%
              </div>
            </div>
            <div className="bg-[#0B1220] border border-[#1B2942] rounded-xl p-3.5">
              <div className="text-[11px] text-slate-400">Profit Factor</div>
              <div className="text-xl font-bold font-mono tabular-nums text-[#38BDF8] mt-1">
                {(summary.profitFactor ?? 0).toFixed(2)}
              </div>
            </div>
            <div className="bg-[#0B1220] border border-[#1B2942] rounded-xl p-3.5">
              <div className="text-[11px] text-slate-400">Expectancy</div>
              <div
                className={`text-xl font-bold font-mono tabular-nums mt-1 ${
                  (summary.expectancyPct ?? summary.avgNetMovePct) >= 0
                    ? 'text-[#10B981]'
                    : 'text-[#EF4444]'
                }`}
              >
                {formatPct(summary.expectancyPct ?? summary.avgNetMovePct)}
              </div>
            </div>
            <div className="bg-[#0B1220] border border-[#1B2942] rounded-xl p-3.5">
              <div className="text-[11px] text-slate-400">
                {isAr ? 'صافي العائد التراكمي' : 'Net Profit %'}
              </div>
              <div
                className={`text-xl font-bold font-mono tabular-nums mt-1 ${
                  (summary.netProfitPct ?? 0) >= 0 ? 'text-[#10B981]' : 'text-[#EF4444]'
                }`}
              >
                {formatPct(summary.netProfitPct ?? 0)}
              </div>
            </div>
            <div className="bg-[#0B1220] border border-[#1B2942] rounded-xl p-3.5">
              <div className="text-[11px] text-slate-400">Sharpe Ratio</div>
              <div className="text-xl font-bold font-mono tabular-nums text-white mt-1">
                {summary.sharpeRatio !== null && summary.sharpeRatio !== undefined
                  ? summary.sharpeRatio.toFixed(2)
                  : '—'}
              </div>
            </div>
            <div className="bg-[#0B1220] border border-[#1B2942] rounded-xl p-3.5">
              <div className="text-[11px] text-slate-400">MAE / MFE</div>
              <div className="text-sm font-bold font-mono tabular-nums text-slate-200 mt-1.5">
                <span className="text-[#EF4444]">{(summary.avgMaePct ?? 0).toFixed(2)}%</span>
                {' / '}
                <span className="text-[#10B981]">+{(summary.avgMfePct ?? summary.avgMaxFavorablePct).toFixed(2)}%</span>
              </div>
            </div>
            <div className="bg-[#0B1220] border border-[#1B2942] rounded-xl p-3.5">
              <div className="text-[11px] text-slate-400">
                {isAr ? 'أكبر تراجع' : 'Max Drawdown'}
              </div>
              <div className="text-xl font-bold font-mono tabular-nums text-[#EF4444] mt-1">
                -{summary.maxDrawdownPct.toFixed(2)}%
              </div>
            </div>
          </div>

          {/* Institutional Validation Grid: In-Sample / Out-of-Sample, Regimes & Wilson CI Calibration */}
          {(summary.inSample || summary.outOfSample) && (
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
              {/* Walk-Forward & IS/OOS */}
              <div className="bg-[#0B1220] border border-[#1B2942] rounded-xl p-4 space-y-2 text-xs">
                <div className="flex items-center justify-between">
                  <h3 className="font-bold text-white">
                    {isAr ? 'اختبار خارج العينة (Walk-Forward IS/OOS)' : 'In-Sample vs Out-of-Sample & Folds'}
                  </h3>
                  <span className="text-[10px] font-mono text-slate-400">
                    TP:{summary.tpHitCount ?? 0} · SL:{summary.slHitCount ?? 0}
                    {(summary.conservativeTieBreakCount ?? 0) > 0 && ` (TieSL:${summary.conservativeTieBreakCount})`}
                  </span>
                </div>
                <div className="space-y-1.5 font-mono tabular-nums">
                  {[summary.inSample, summary.outOfSample, ...(summary.walkForwardFolds || [])]
                    .filter(Boolean)
                    .map((split) => (
                      <div
                        key={split!.label}
                        className="flex items-center justify-between px-2.5 py-1.5 rounded bg-[#060A13] border border-[#172236]"
                      >
                        <span className="text-slate-300">{split!.label}</span>
                        <span className="text-slate-400">n={split!.signalCount}</span>
                        <span className="text-[#F0B90B]">{split!.winRatePct}%</span>
                        <span className="text-[#38BDF8]">PF {split!.profitFactor}</span>
                        <span
                          className={
                            split!.netProfitPct >= 0 ? 'text-[#10B981]' : 'text-[#EF4444]'
                          }
                        >
                          {formatPct(split!.netProfitPct)}
                        </span>
                      </div>
                    ))}
                </div>
              </div>

              {/* Regime Breakdown & Fee Sensitivity */}
              <div className="bg-[#0B1220] border border-[#1B2942] rounded-xl p-4 space-y-3 text-xs">
                <div>
                  <h3 className="font-bold text-white mb-2">
                    {isAr ? 'الأداء حسب نظام السوق (Regime)' : 'Performance by Market Regime'}
                  </h3>
                  <div className="space-y-1 font-mono tabular-nums">
                    {(summary.regimeBreakdown || []).map((rg) => (
                      <div
                        key={rg.regime}
                        className="flex items-center justify-between px-2.5 py-1.5 rounded bg-[#060A13] border border-[#172236]"
                      >
                        <span className="uppercase text-slate-300">{rg.regime}</span>
                        <span className="text-slate-400">n={rg.trades}</span>
                        <span className="text-[#F0B90B]">{rg.winRatePct}%</span>
                        <span className="text-[#38BDF8]">PF {rg.profitFactor}</span>
                        <span
                          className={
                            rg.netProfitPct >= 0 ? 'text-[#10B981]' : 'text-[#EF4444]'
                          }
                        >
                          {formatPct(rg.netProfitPct)}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>

                <div>
                  <h4 className="font-bold text-slate-200 mb-1.5">
                    {isAr ? 'حساسية العمولات والانزلاق' : 'Fee & Slippage Sensitivity'}
                  </h4>
                  <div className="grid grid-cols-3 gap-1.5 font-mono tabular-nums text-[11px]">
                    {(summary.sensitivityMatrix || []).slice(0, 6).map((cell, i) => (
                      <div
                        key={i}
                        className="p-1.5 rounded bg-[#060A13] border border-[#172236]"
                      >
                        <div className="text-slate-400">
                          Cost {cell.roundTripCostPct}%
                        </div>
                        <div
                          className={
                            cell.netProfitPct >= 0 ? 'text-[#10B981]' : 'text-[#EF4444]'
                          }
                        >
                          {formatPct(cell.netProfitPct)} (PF {cell.profitFactor})
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              </div>

              {/* Empirical Reliability Calibration */}
              {summary.calibration && (
                <div className="bg-[#0B1220] border border-[#1B2942] rounded-xl p-4 space-y-2 text-xs">
                  <h3 className="font-bold text-white">
                    {isAr
                      ? 'المعايرة التجريبية للدرجات (Wilson 95% CI)'
                      : 'Empirical Score Calibration (95% Wilson CI)'}
                  </h3>
                  <div className="space-y-1.5 font-mono tabular-nums">
                    {summary.calibration.buckets.map((b) => (
                      <div
                        key={b.bucket}
                        className="flex items-center justify-between px-2.5 py-1.5 rounded bg-[#060A13] border border-[#172236]"
                      >
                        <span className="text-white font-bold">{b.bucket}</span>
                        <span className="text-slate-400">
                          n={b.tradesCount}
                          {b.smallSampleWarning && b.tradesCount > 0 ? ' (<20)' : ''}
                        </span>
                        <span className="text-[#10B981]">{b.empiricalWinRatePct}%</span>
                        <span className="text-[10px] text-slate-400">
                          [{b.ciLow95Pct}–{b.ciHigh95Pct}%]
                        </span>
                      </div>
                    ))}
                  </div>
                  <p className="text-[11px] text-slate-400 pt-1">
                    {isAr ? summary.calibration.noteAr : summary.calibration.noteEn}
                  </p>
                </div>
              )}
            </div>
          )}

          {/* Chart */}
          <div className="bg-[#0B1220] border border-[#1B2942] rounded-xl p-4">
            <div className="text-xs text-slate-400 mb-2">
              {isAr
                ? 'توزيع الإشارات التاريخية على الرسم البياني (الأرقام = درجة الإشارة)'
                : 'Historical Signal Markers on Chart (numbers = signal score)'}
            </div>
            <div ref={chartRef} className="w-full" />
          </div>

          {/* Strategy Comparison */}
          {comparison.length > 0 && (
            <div className="bg-[#0B1220] border border-[#1B2942] rounded-xl p-4 overflow-x-auto">
              <h3 className="text-sm font-bold text-white mb-2">
                {isAr ? 'مقارنة نتائج الاختبارات' : 'Strategy Run Comparison'}
              </h3>
              <table className="w-full text-xs">
                <thead>
                  <tr className="text-slate-400 border-b border-[#1E2D47]">
                    <th className="py-2 text-start">{isAr ? 'الاستراتيجية : الإطار' : 'Strategy : TF'}</th>
                    <th className="py-2 text-end">{isAr ? 'العملة' : 'Symbol'}</th>
                    <th className="py-2 text-end">{isAr ? 'الإشارات' : 'Signals'}</th>
                    <th className="py-2 text-end">{isAr ? 'التحقق' : 'Met %'}</th>
                    <th className="py-2 text-end">{isAr ? 'متوسط الحركة' : 'Avg Net'}</th>
                    <th className="py-2 text-end">{isAr ? 'أكبر تراجع' : 'Max DD'}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#152036]">
                  {comparison.map((c) => (
                    <tr key={c.strategy + c.summary.config.symbol}>
                      <td className="py-2 font-mono text-white">{c.strategy}</td>
                      <td className="py-2 text-end font-mono text-slate-300">
                        {c.summary.config.symbol}
                      </td>
                      <td className="py-2 text-end font-mono tabular-nums text-slate-200">
                        {c.summary.signalCount}
                      </td>
                      <td className="py-2 text-end font-mono tabular-nums text-[#F0B90B]">
                        {c.summary.conditionMetRatePct.toFixed(1)}%
                      </td>
                      <td
                        className={`py-2 text-end font-mono tabular-nums ${
                          c.summary.avgNetMovePct >= 0
                            ? 'text-[#10B981]'
                            : 'text-[#EF4444]'
                        }`}
                      >
                        {formatPct(c.summary.avgNetMovePct)}
                      </td>
                      <td className="py-2 text-end font-mono tabular-nums text-[#EF4444]">
                        -{c.summary.maxDrawdownPct.toFixed(2)}%
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {/* Trade Log */}
          <div className="bg-[#0B1220] border border-[#1B2942] rounded-xl p-4 overflow-x-auto">
            <h3 className="text-sm font-bold text-white mb-2">
              {isAr ? 'سجل الإشارات التاريخية' : 'Historical Signal Sample'}
            </h3>
            <table className="w-full text-xs">
              <thead>
                <tr className="text-slate-400 border-b border-[#1E2D47]">
                  <th className="py-2 text-start">{isAr ? 'الوقت' : 'Time'}</th>
                  <th className="py-2 text-start">{isAr ? 'التصنيف' : 'Classification'}</th>
                  <th className="py-2 text-end">{isAr ? 'الدرجة' : 'Score'}</th>
                  <th className="py-2 text-end">{isAr ? 'سعر الدخول' : 'Entry'}</th>
                  <th className="py-2 text-end">{isAr ? 'سعر الخروج' : 'Exit'}</th>
                  <th className="py-2 text-end">{isAr ? 'أعلى حركة' : 'Max Fav'}</th>
                  <th className="py-2 text-end">{isAr ? 'الصافي بعد الرسوم' : 'Net Return'}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#152036]">
                {summary.trades.slice(0, 50).map((tr) => (
                  <tr key={tr.index}>
                    <td className="py-2 font-mono text-slate-400">
                      {formatDateTime(tr.time, lang)}
                    </td>
                    <td className="py-2 text-slate-200">{tr.classification}</td>
                    <td className="py-2 text-end font-mono tabular-nums text-[#F0B90B]">
                      {tr.score}
                    </td>
                    <td className="py-2 text-end font-mono tabular-nums text-slate-200">
                      ${formatPrice(tr.entryPrice)}
                    </td>
                    <td className="py-2 text-end font-mono tabular-nums text-slate-200">
                      ${formatPrice(tr.exitPrice)}
                    </td>
                    <td className="py-2 text-end font-mono tabular-nums text-[#10B981]">
                      +{tr.maxFavorablePct.toFixed(2)}%
                    </td>
                    <td
                      className={`py-2 text-end font-mono tabular-nums font-semibold ${
                        tr.netReturnPct >= 0
                          ? 'text-[#10B981]'
                          : 'text-[#EF4444]'
                      }`}
                    >
                      {formatPct(tr.netReturnPct)}
                    </td>
                  </tr>
                ))}
                {summary.trades.length === 0 && (
                  <tr>
                    <td colSpan={7} className="py-6 text-center text-slate-400">
                      {isAr
                        ? 'لم تنطبق شروط الدرجة الدنيا على هذه العينة التاريخية.'
                        : 'No historical bars met the minimum score threshold in this sample.'}
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  );
};
