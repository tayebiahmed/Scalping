import {
  CandlestickSeries,
  ColorType,
  createChart,
  HistogramSeries,
  LineSeries,
  type IChartApi,
  type IPriceLine,
  type ISeriesApi,
  type Time,
} from 'lightweight-charts';
import { Activity, LineChart, Maximize2, RefreshCw } from 'lucide-react';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { fetchClosedKlinesClient, safeFetchJson } from '../engine/binanceClient.ts';
import { emaSeries } from '../engine/indicators.ts';
import type { Candle, Language, Timeframe, UnifiedScanResult } from '../engine/types.ts';
import { formatPrice } from '../utils/format.ts';

interface LiveTerminalChartProps {
  symbol: string;
  availableSymbols: string[];
  onSelectSymbol: (sym: string) => void;
  timeframe: Timeframe;
  onSelectTimeframe: (tf: Timeframe) => void;
  liveScanResult?: UnifiedScanResult;
  entryPrice?: number;
  targetPrice?: number;
  lang: Language;
  onOpenFullChart: (symbol: string, timeframe: Timeframe) => void;
}

const TERMINAL_TIMEFRAMES: Timeframe[] = ['1m', '5m', '15m', '1h', '4h'];

export const LiveTerminalChart: React.FC<LiveTerminalChartProps> = ({
  symbol,
  availableSymbols,
  onSelectSymbol,
  timeframe,
  onSelectTimeframe,
  liveScanResult,
  entryPrice,
  targetPrice,
  lang,
  onOpenFullChart,
}) => {
  const isAr = lang === 'ar';
  const containerRef = useRef<HTMLDivElement>(null);
  const chartRef = useRef<IChartApi | null>(null);
  const candleSeriesRef = useRef<ISeriesApi<'Candlestick'> | null>(null);
  const liveLineRef = useRef<IPriceLine | null>(null);
  const candlesRef = useRef<Candle[]>([]);

  const [candles, setCandles] = useState<Candle[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const livePrice = liveScanResult?.price;
  const priceChangePct = liveScanResult?.priceChangePercent ?? 0;

  const [priceFlash, setPriceFlash] = useState<'up' | 'down' | null>(null);
  const prevPriceRef = useRef<number | undefined>(livePrice);
  useEffect(() => {
    const prev = prevPriceRef.current;
    if (
      typeof prev === 'number' &&
      typeof livePrice === 'number' &&
      Number.isFinite(livePrice) &&
      prev !== livePrice
    ) {
      setPriceFlash(livePrice > prev ? 'up' : 'down');
      const timer = setTimeout(() => setPriceFlash(null), 320);
      prevPriceRef.current = livePrice;
      return () => clearTimeout(timer);
    }
    prevPriceRef.current = livePrice;
  }, [livePrice]);

  const fetchCandles = useCallback(
    async (silent = false) => {
      if (!symbol) return;
      if (!silent) setLoading(true);
      setError(null);
      try {
        const res = await safeFetchJson<{ ok: boolean; candles: Candle[]; error?: string }>(
          `/api/klines?symbol=${encodeURIComponent(symbol)}&interval=${encodeURIComponent(timeframe)}&limit=140`,
          undefined,
          5500
        );
        if (res.ok && res.data && Array.isArray(res.data.candles) && res.data.candles.length > 0) {
          setCandles(res.data.candles);
          return;
        }
        const direct = await fetchClosedKlinesClient(symbol, timeframe, 140);
        if (direct.length > 0) {
          setCandles(direct);
        } else if (!silent) {
          setError(isAr ? 'تعذر تحميل الشموع حالياً' : 'Could not load candles');
        }
      } catch (err) {
        if (!silent) {
          setError(err instanceof Error ? err.message : 'Chart load error');
        }
      } finally {
        if (!silent) setLoading(false);
      }
    },
    [symbol, timeframe, isAr]
  );

  useEffect(() => {
    fetchCandles(false);
  }, [fetchCandles]);

  useEffect(() => {
    const intervalMs = timeframe === '1m' ? 12_000 : timeframe === '5m' ? 20_000 : 35_000;
    const id = setInterval(() => {
      fetchCandles(true);
    }, intervalMs);
    return () => clearInterval(id);
  }, [timeframe, fetchCandles]);

  const indicators = useMemo(() => {
    if (candles.length < 24) return null;
    const closes = candles.map((c) => c.c);
    return {
      ema9: emaSeries(closes, 9),
      ema21: emaSeries(closes, 21),
    };
  }, [candles]);

  useEffect(() => {
    candlesRef.current = candles;
    if (!candles.length || !containerRef.current) return;

    const chart = createChart(containerRef.current, {
      layout: {
        background: { type: ColorType.Solid, color: '#070E1C' },
        textColor: '#8FA3C0',
      },
      grid: {
        vertLines: { color: '#111D33' },
        horzLines: { color: '#111D33' },
      },
      crosshair: {
        vertLine: { color: '#38BDF8', labelBackgroundColor: '#16253E' },
        horzLine: { color: '#38BDF8', labelBackgroundColor: '#16253E' },
      },
      timeScale: {
        borderColor: '#17253D',
        timeVisible: true,
        rightOffset: 6,
      },
      rightPriceScale: {
        borderColor: '#17253D',
      },
      width: containerRef.current.clientWidth,
      height: 315,
    });
    chartRef.current = chart;

    const series = chart.addSeries(CandlestickSeries, {
      upColor: '#10B981',
      downColor: '#F43F5E',
      borderUpColor: '#10B981',
      borderDownColor: '#F43F5E',
      wickUpColor: '#34D399',
      wickDownColor: '#FB7185',
    });
    candleSeriesRef.current = series;

    const toTime = (c: Candle) => Math.floor(c.openTime / 1000) as Time;

    series.setData(
      candles.map((c) => ({
        time: toTime(c),
        open: c.o,
        high: c.h,
        low: c.l,
        close: c.c,
      }))
    );

    const volSeries = chart.addSeries(HistogramSeries, {
      priceFormat: { type: 'volume' },
      priceScaleId: '',
    });
    volSeries.priceScale().applyOptions({
      scaleMargins: { top: 0.82, bottom: 0 },
    });
    volSeries.setData(
      candles.map((c) => ({
        time: toTime(c),
        value: c.v,
        color: c.c >= c.o ? 'rgba(16, 185, 129, 0.28)' : 'rgba(244, 63, 94, 0.28)',
      }))
    );

    if (indicators) {
      const ema9Line = chart.addSeries(LineSeries, {
        color: '#F0B90B',
        lineWidth: 1,
        priceLineVisible: false,
      });
      ema9Line.setData(
        candles
          .map((c, idx) =>
            Number.isFinite(indicators.ema9[idx])
              ? { time: toTime(c), value: indicators.ema9[idx] }
              : null
          )
          .filter((x): x is { time: Time; value: number } => x !== null)
      );

      const ema21Line = chart.addSeries(LineSeries, {
        color: '#38BDF8',
        lineWidth: 1,
        priceLineVisible: false,
      });
      ema21Line.setData(
        candles
          .map((c, idx) =>
            Number.isFinite(indicators.ema21[idx])
              ? { time: toTime(c), value: indicators.ema21[idx] }
              : null
          )
          .filter((x): x is { time: Time; value: number } => x !== null)
      );
    }

    if (entryPrice && Number.isFinite(entryPrice) && entryPrice > 0) {
      series.createPriceLine({
        price: entryPrice,
        color: '#F0B90B',
        lineWidth: 2,
        lineStyle: 0,
        axisLabelVisible: true,
        title: isAr ? 'دخول' : 'ENTRY',
      });
    }

    if (targetPrice && Number.isFinite(targetPrice) && targetPrice > 0) {
      series.createPriceLine({
        price: targetPrice,
        color: '#10B981',
        lineWidth: 2,
        lineStyle: 2,
        axisLabelVisible: true,
        title: isAr ? 'هدف الربح' : 'TARGET',
      });
    }

    const latestPrice =
      livePrice && Number.isFinite(livePrice) ? livePrice : candles[candles.length - 1]?.c;
    if (latestPrice && Number.isFinite(latestPrice)) {
      liveLineRef.current = series.createPriceLine({
        price: latestPrice,
        color: '#38BDF8',
        lineWidth: 1,
        lineStyle: 3,
        axisLabelVisible: true,
        title: isAr ? 'حي' : 'LIVE',
      });
    } else {
      liveLineRef.current = null;
    }

    chart.timeScale().fitContent();

    const resizeObserver = new ResizeObserver(() => {
      if (containerRef.current && chartRef.current) {
        chartRef.current.applyOptions({ width: containerRef.current.clientWidth });
      }
    });
    resizeObserver.observe(containerRef.current);

    return () => {
      resizeObserver.disconnect();
      chart.remove();
      chartRef.current = null;
      candleSeriesRef.current = null;
      liveLineRef.current = null;
    };
  }, [candles, indicators, entryPrice, targetPrice, isAr]);

  // Real-time WebSocket tick sync on live price line & latest candle close
  useEffect(() => {
    const series = candleSeriesRef.current;
    if (!series || typeof livePrice !== 'number' || !Number.isFinite(livePrice) || livePrice <= 0) {
      return;
    }
    if (liveLineRef.current) {
      liveLineRef.current.applyOptions({ price: livePrice });
    } else {
      liveLineRef.current = series.createPriceLine({
        price: livePrice,
        color: '#38BDF8',
        lineWidth: 1,
        lineStyle: 3,
        axisLabelVisible: true,
        title: isAr ? 'حي' : 'LIVE',
      });
    }

    const last = candlesRef.current[candlesRef.current.length - 1];
    if (last) {
      series.update({
        time: Math.floor(last.openTime / 1000) as Time,
        open: last.o,
        high: Math.max(last.h, livePrice),
        low: Math.min(last.l, livePrice),
        close: livePrice,
      });
    }
  }, [livePrice, isAr]);

  const selectableSymbols = useMemo(() => {
    const set = new Set<string>([symbol, 'BTCUSDT', 'ETHUSDT', 'SOLUSDT', ...availableSymbols]);
    return Array.from(set).filter(Boolean).slice(0, 24);
  }, [symbol, availableSymbols]);

  const baseSymbolLabel = symbol.endsWith('USDT') ? `${symbol.slice(0, -4)}/USDT` : symbol;

  return (
    <section className="rounded-2xl border border-[#1E314F] bg-gradient-to-b from-[#0C1628] to-[#070E1C] shadow-xl shadow-black/30 overflow-hidden">
      {/* Top Toolbar */}
      <div className="px-4 sm:px-5 py-3 border-b border-[#162640] flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3 min-w-0">
          {/* Pair Selector */}
          <div className="flex items-center gap-2">
            <span className="w-8 h-8 rounded-lg bg-[#F0B90B]/15 border border-[#F0B90B]/35 flex items-center justify-center shrink-0">
              <LineChart className="w-4 h-4 text-[#F0B90B]" />
            </span>
            <select
              aria-label={isAr ? 'اختر العملة' : 'Select Pair'}
              value={symbol}
              onChange={(e) => onSelectSymbol(e.target.value)}
              className="rounded-lg border border-[#24395B] bg-[#08101E] px-2.5 py-1.5 font-mono text-sm font-bold text-white outline-none focus:border-sky-400 cursor-pointer"
            >
              {selectableSymbols.map((s) => (
                <option key={s} value={s}>
                  {s.endsWith('USDT') ? `${s.slice(0, -4)}/USDT` : s}
                </option>
              ))}
            </select>
          </div>

          {/* Live Flashing Price */}
          {typeof livePrice === 'number' && Number.isFinite(livePrice) && livePrice > 0 && (
            <div className="flex items-center gap-2 font-mono tabular-nums">
              <span
                className={`text-base sm:text-lg font-bold transition-colors duration-200 ${
                  priceFlash === 'up'
                    ? 'text-emerald-300'
                    : priceFlash === 'down'
                      ? 'text-rose-300'
                      : 'text-white'
                }`}
              >
                ${formatPrice(livePrice)}
              </span>
              <span
                className={`text-xs font-semibold ${
                  priceChangePct >= 0 ? 'text-emerald-400' : 'text-rose-400'
                }`}
              >
                {priceChangePct >= 0 ? '+' : ''}
                {priceChangePct.toFixed(2)}%
              </span>
            </div>
          )}

          {/* Timeframe Switcher */}
          <div className="flex items-center gap-1 p-1 rounded-lg border border-[#1B2C47] bg-[#060C18]">
            {TERMINAL_TIMEFRAMES.map((tf) => (
              <button
                key={tf}
                type="button"
                onClick={() => onSelectTimeframe(tf)}
                className={`px-2 py-1 rounded text-[11px] font-mono font-semibold transition-colors ${
                  timeframe === tf
                    ? 'bg-sky-500/20 text-sky-300 border border-sky-400/40'
                    : 'text-slate-400 hover:text-white border border-transparent'
                }`}
              >
                {tf}
              </button>
            ))}
          </div>
        </div>

        {/* Right Status & Tools */}
        <div className="flex items-center gap-2 shrink-0">
          <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-emerald-300">
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
            <span>{isAr ? `تداول مباشر · ${baseSymbolLabel}` : `Live · ${baseSymbolLabel}`}</span>
          </span>

          <button
            type="button"
            onClick={() => fetchCandles(false)}
            title={isAr ? 'تحديث الشموع' : 'Refresh candles'}
            className="p-1.5 rounded-lg border border-[#1E314F] bg-[#08101E] text-slate-300 hover:text-white hover:border-sky-400/40 transition-colors"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin text-sky-400' : ''}`} />
          </button>

          <button
            type="button"
            onClick={() => onOpenFullChart(symbol, timeframe)}
            title={isAr ? 'فتح الشارت الاحترافي الكامل' : 'Open full pro chart'}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-[#1E314F] bg-[#08101E] text-[11px] font-medium text-slate-200 hover:text-white hover:border-sky-400/50 transition-colors whitespace-nowrap"
          >
            <Maximize2 className="w-3.5 h-3.5 text-sky-400" />
            <span className="hidden sm:inline">{isAr ? 'شارت كامل' : 'Expand'}</span>
          </button>
        </div>
      </div>

      {/* Chart Canvas */}
      <div className="relative bg-[#070E1C]">
        {error && candles.length === 0 ? (
          <div className="h-[315px] flex flex-col items-center justify-center gap-2 text-xs text-slate-400">
            <Activity className="w-5 h-5 text-slate-500" />
            <span>{error}</span>
            <button
              type="button"
              onClick={() => fetchCandles(false)}
              className="px-3 py-1.5 rounded-md bg-sky-500/15 border border-sky-400/35 text-sky-300 font-semibold"
            >
              {isAr ? 'إعادة المحاولة' : 'Retry'}
            </button>
          </div>
        ) : (
          <div ref={containerRef} className="w-full h-[315px]" />
        )}

        {loading && candles.length === 0 && (
          <div className="absolute inset-0 flex items-center justify-center bg-[#070E1C]/80 text-xs text-slate-400">
            {isAr ? 'جارٍ تحميل الشموع المباشرة...' : 'Loading live candles...'}
          </div>
        )}
      </div>

      {/* Subtle Bottom Indicator Legend */}
      <div className="px-4 py-2 border-t border-[#142238] bg-[#060C18] flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono tabular-nums text-slate-400">
        <div className="flex flex-wrap items-center gap-3">
          <span className="text-[#F0B90B]">EMA 9</span>
          <span className="text-sky-400">EMA 21</span>
          {entryPrice ? (
            <span className="text-amber-300">
              {isAr ? 'دخول:' : 'Entry:'} ${formatPrice(entryPrice)}
            </span>
          ) : null}
          {targetPrice ? (
            <span className="text-emerald-400">
              {isAr ? 'الهدف:' : 'TP:'} ${formatPrice(targetPrice)}
            </span>
          ) : null}
        </div>
        <span className="font-sans text-[11px] text-slate-400">
          {isAr
            ? 'السعر الحي ينبض من بث Binance · تأكيد النمط على إغلاق الشمعة'
            : 'Live tick stream from Binance · Pattern confirmation on closed candle'}
        </span>
      </div>
    </section>
  );
};
