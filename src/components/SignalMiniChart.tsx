import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  CandlestickSeries,
  ColorType,
  createChart,
  HistogramSeries,
  LineSeries,
  type IChartApi,
  type Time,
} from 'lightweight-charts';
import { AlertTriangle, RefreshCw } from 'lucide-react';
import { fetchClosedKlinesClient, safeFetchJson } from '../engine/binanceClient.ts';
import {
  calcIndicators,
  calculateMacdSeries,
  calculateVwapSeries,
  emaSeries,
  rsiSeries,
} from '../engine/indicators.ts';
import type { Candle, Language, Timeframe, UnifiedScanResult } from '../engine/types.ts';

interface SignalMiniChartProps {
  coin: UnifiedScanResult;
  lang: Language;
  initialTimeframe?: Timeframe;
}

const CHART_TIMEFRAMES: Timeframe[] = ['5m', '15m', '1h', '4h'];

export const SignalMiniChart: React.FC<SignalMiniChartProps> = ({
  coin,
  lang,
  initialTimeframe,
}) => {
  const ar = lang === 'ar';
  const defaultTf: Timeframe =
    initialTimeframe ||
    (CHART_TIMEFRAMES.includes(coin.earlyDetection?.timeframe)
      ? coin.earlyDetection.timeframe
      : '15m');

  const [tf, setTf] = useState<Timeframe>(defaultTf);
  const [candles, setCandles] = useState<Candle[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setTf(defaultTf);
  }, [coin.symbol, defaultTf]);

  const loadCandles = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await safeFetchJson<{ ok: boolean; candles: Candle[] }>(
        `/api/klines?symbol=${encodeURIComponent(coin.symbol)}&interval=${encodeURIComponent(tf)}&limit=120`,
        undefined,
        5500
      );
      if (res.ok && res.data?.candles?.length) {
        setCandles(res.data.candles);
        setLoading(false);
        return;
      }
      const fallback = await fetchClosedKlinesClient(coin.symbol, tf, 120);
      if (fallback.length > 0) {
        setCandles(fallback);
      } else {
        setError(ar ? 'لا توجد شموع متاحة لهذا الزوج حالياً.' : 'No candlestick bars returned.');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : ar ? 'فشل تحميل الشارت' : 'Failed to load chart');
    } finally {
      setLoading(false);
    }
  }, [coin.symbol, tf, ar]);

  useEffect(() => {
    void loadCandles();
  }, [loadCandles]);

  const indicatorReadout = useMemo(() => {
    if (candles.length < 30) return null;
    const closes = candles.map((c) => c.c);
    const e9 = emaSeries(closes, 9);
    const e21 = emaSeries(closes, 21);
    const vwap = calculateVwapSeries(candles, 24);
    const rsi = rsiSeries(closes, 14);
    const macd = calculateMacdSeries(closes);
    const snap = calcIndicators(candles);
    const lastIdx = candles.length - 1;
    return {
      e9,
      e21,
      vwap,
      lastRsi: rsi[lastIdx] ?? snap.rsi,
      lastMacdHist: macd[lastIdx]?.histogram ?? snap.macd.histogram,
      lastVwap: vwap[lastIdx] ?? snap.vwap,
    };
  }, [candles]);

  useEffect(() => {
    if (!containerRef.current || candles.length < 15 || !indicatorReadout) return;

    const el = containerRef.current;
    const chart: IChartApi = createChart(el, {
      width: Math.max(280, el.clientWidth),
      height: 240,
      layout: {
        background: { type: ColorType.Solid, color: '#060B16' },
        textColor: '#94A3B8',
      },
      grid: {
        vertLines: { color: '#111C30' },
        horzLines: { color: '#111C30' },
      },
      rightPriceScale: {
        borderColor: '#1A2740',
      },
      timeScale: {
        borderColor: '#1A2740',
        timeVisible: true,
      },
    });

    const candleSeries = chart.addSeries(CandlestickSeries, {
      upColor: '#10B981',
      downColor: '#E11D48',
      borderVisible: false,
      wickUpColor: '#10B981',
      wickDownColor: '#E11D48',
    });

    candleSeries.setData(
      candles.map((c) => ({
        time: Math.floor(c.openTime / 1000) as Time,
        open: c.o,
        high: c.h,
        low: c.l,
        close: c.c,
      }))
    );

    const volumeSeries = chart.addSeries(HistogramSeries, {
      priceFormat: { type: 'volume' },
      priceScaleId: '',
    });
    volumeSeries.priceScale().applyOptions({
      scaleMargins: { top: 0.78, bottom: 0 },
    });
    volumeSeries.setData(
      candles.map((c) => ({
        time: Math.floor(c.openTime / 1000) as Time,
        value: c.v,
        color: c.c >= c.o ? 'rgba(16, 185, 129, 0.28)' : 'rgba(225, 29, 72, 0.28)',
      }))
    );

    const ema9Line = chart.addSeries(LineSeries, {
      color: '#06B6D4',
      lineWidth: 1,
      priceLineVisible: false,
    });
    ema9Line.setData(
      candles
        .map((c, idx) =>
          Number.isFinite(indicatorReadout.e9[idx])
            ? { time: Math.floor(c.openTime / 1000) as Time, value: indicatorReadout.e9[idx] }
            : null
        )
        .filter((x): x is { time: Time; value: number } => Boolean(x))
    );

    const vwapLine = chart.addSeries(LineSeries, {
      color: '#F59E0B',
      lineWidth: 1,
      priceLineVisible: false,
    });
    vwapLine.setData(
      candles
        .map((c, idx) =>
          Number.isFinite(indicatorReadout.vwap[idx])
            ? { time: Math.floor(c.openTime / 1000) as Time, value: indicatorReadout.vwap[idx] }
            : null
        )
        .filter((x): x is { time: Time; value: number } => Boolean(x))
    );

    // Reference price lines (Simulated Reference Entry / SL / TP1)
    const refs = coin.referenceLevels;
    if (refs.entryPrice > 0) {
      candleSeries.createPriceLine({
        price: refs.entryPrice,
        color: '#3B82F6',
        lineWidth: 1,
        lineStyle: 2,
        axisLabelVisible: true,
        title: 'ENTRY',
      });
    }
    if (refs.stopLoss > 0) {
      candleSeries.createPriceLine({
        price: refs.stopLoss,
        color: '#E11D48',
        lineWidth: 1,
        lineStyle: 2,
        axisLabelVisible: true,
        title: 'SL',
      });
    }
    if (refs.tp1 > 0) {
      candleSeries.createPriceLine({
        price: refs.tp1,
        color: '#10B981',
        lineWidth: 1,
        lineStyle: 2,
        axisLabelVisible: true,
        title: 'TP1',
      });
    }

    chart.timeScale().fitContent();

    const onResize = () => {
      if (containerRef.current) {
        chart.applyOptions({ width: Math.max(280, containerRef.current.clientWidth) });
      }
    };
    window.addEventListener('resize', onResize);

    return () => {
      window.removeEventListener('resize', onResize);
      chart.remove();
    };
  }, [candles, indicatorReadout, coin.referenceLevels]);

  return (
    <div className="space-y-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1.5">
          {CHART_TIMEFRAMES.map((frame) => (
            <button
              key={frame}
              type="button"
              onClick={() => setTf(frame)}
              className={`rounded-md px-2.5 py-1 font-mono text-[11px] font-bold transition-colors ${
                tf === frame
                  ? 'border border-cyan-400/50 bg-cyan-400/15 text-cyan-200'
                  : 'border border-[#1A2740] bg-[#060B16] text-slate-400 hover:text-white'
              }`}
            >
              {frame.toUpperCase()}
            </button>
          ))}
        </div>

        {indicatorReadout && (
          <div className="flex flex-wrap items-center gap-2 font-mono tabular-nums text-[10px] text-slate-300">
            <span className="text-cyan-300">EMA9</span>
            <span className="text-amber-300">VWAP</span>
            <span>RSI: {indicatorReadout.lastRsi.toFixed(1)}</span>
            <span
              className={
                indicatorReadout.lastMacdHist >= 0 ? 'text-emerald-300' : 'text-rose-300'
              }
            >
              MACD: {indicatorReadout.lastMacdHist >= 0 ? '+' : ''}
              {indicatorReadout.lastMacdHist.toFixed(5)}
            </span>
          </div>
        )}
      </div>

      {loading ? (
        <div className="h-[240px] w-full animate-pulse rounded-xl border border-[#1A2740] bg-[#070D19]" />
      ) : error ? (
        <div className="flex h-[240px] flex-col items-center justify-center gap-2 rounded-xl border border-rose-500/35 bg-rose-950/20 p-4 text-center text-xs text-rose-200">
          <AlertTriangle className="h-5 w-5 text-rose-300" />
          <span>{error}</span>
          <button
            type="button"
            onClick={() => void loadCandles()}
            className="inline-flex items-center gap-1 rounded-lg border border-rose-400/40 px-3 py-1 text-[11px] font-semibold hover:bg-rose-500/20"
          >
            <RefreshCw className="h-3 w-3" />
            <span>{ar ? 'إعادة التحميل' : 'Retry'}</span>
          </button>
        </div>
      ) : (
        <div
          ref={containerRef}
          className="w-full overflow-hidden rounded-xl border border-[#1A2740]"
        />
      )}
    </div>
  );
};
